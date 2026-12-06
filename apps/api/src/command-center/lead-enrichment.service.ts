import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Lead, EnrichmentStatus } from './lead.entity';
import { MailerService } from './mailer.service';
import { GrowthBus } from '../growth/growth-bus';
import { LlmService } from '../ai/services/llm.service';

interface ApolloPerson {
  name?: string;
  title?: string;
  linkedin_url?: string;
  city?: string;
  state?: string;
  country?: string;
  organization?: {
    name?: string;
    estimated_num_employees?: number;
    industry?: string;
  };
}

interface ApolloEnrichment {
  company:  string | null;
  title:    string | null;
  size:     string | null;
  location: string | null;
  linkedin: string | null;
  industry: string | null;
}

interface IntentResult {
  intent:    'demo' | 'pricing' | 'info' | 'support' | 'unknown';
  urgency:   'immediate' | '30days' | 'exploring' | 'unknown';
  qualified: boolean;
  summary:   string;
}

interface ScoreResult {
  score:              number;
  reason:             string;
  recommended_action: string;
  drafted_reply:      string;
}

@Injectable()
export class LeadEnrichmentService {
  private readonly logger = new Logger(LeadEnrichmentService.name);

  constructor(
    @InjectRepository(Lead)
    private readonly leadRepo: Repository<Lead>,
    private readonly llmService: LlmService,
    private readonly configService: ConfigService,
    private readonly mailer: MailerService,
    private readonly bus: GrowthBus,
  ) {
  }

  async enrichLead(leadId: string): Promise<void> {
    const lead = await this.leadRepo.findOne({ where: { id: leadId } });
    if (!lead) {
      this.logger.warn(`Lead ${leadId} not found - skipping enrichment`);
      return;
    }

    this.logger.log(`Enriching lead ${leadId} (${lead.email})`);

    let apollo: ApolloEnrichment = {
      company: null, title: null, size: null,
      location: null, linkedin: null, industry: null,
    };
    let apolloFailed = false;
    let apolloError: string | null = null;

    try {
      const result = await this.callApollo(lead.email);
      if (result) apollo = result;
    } catch (err) {
      apolloFailed = true;
      apolloError  = (err as Error).message;
      this.logger.warn(`Apollo enrichment failed for ${lead.email}: ${apolloError} - continuing with form data only`);
    }

    let intent: IntentResult;
    try {
      intent = await this.extractIntent(lead, apollo);
    } catch (err) {
      this.logger.error(`Intent extraction failed for ${leadId}: ${(err as Error).message}`);
      throw err;
    }

    let scoreResult: ScoreResult;
    try {
      scoreResult = await this.scoreLead(lead, apollo, intent);
    } catch (err) {
      this.logger.error(`Scoring failed for ${leadId}: ${(err as Error).message}`);
      throw err;
    }

    lead.enriched_company   = apollo.company;
    lead.enriched_title     = apollo.title;
    lead.enriched_size      = apollo.size;
    lead.enriched_location  = apollo.location;
    lead.enriched_linkedin  = apollo.linkedin;
    lead.intent             = intent.intent;
    lead.urgency            = intent.urgency;
    lead.score              = scoreResult.score;
    lead.score_reason       = scoreResult.reason;
    lead.recommended_action = scoreResult.recommended_action;
    lead.enriched_at        = new Date();
    lead.enrichment_status  = 'complete' as EnrichmentStatus;
    lead.enrichment_error   = apolloFailed ? `Apollo: ${apolloError}` : null;
    await this.leadRepo.save(lead);

    try {
      await this.sendEmailAlert(lead, scoreResult);
    } catch (err) {
      this.logger.error(`Email alert failed for ${leadId}: ${(err as Error).message}`);
    }

    if (scoreResult.score >= 7) {
      this.bus.emit('lead.scored_hot', { email: lead.email, lead_id: lead.id, score: scoreResult.score, company: lead.company ?? null });
    }

    if (scoreResult.score >= 8) {
      try {
        await this.sendSmsAlert(lead, scoreResult);
      } catch (err) {
        this.logger.error(`SMS alert failed for ${leadId}: ${(err as Error).message}`);
      }
    }

    this.logger.log(`Lead ${leadId} enriched - score=${scoreResult.score}`);
  }

  private async callApollo(email: string): Promise<ApolloEnrichment | null> {
    const apiKey = this.configService.get<string>('APOLLO_API_KEY');
    if (!apiKey) throw new Error('APOLLO_API_KEY not configured');

    const controller = new AbortController();
    const timeout    = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch('https://api.apollo.io/v1/people/match', {
        method:  'POST',
        headers: {
          'Content-Type':  'application/json',
          'Cache-Control': 'no-cache',
          'x-api-key':     apiKey,
        },
        body:   JSON.stringify({ email, reveal_personal_emails: false }),
        signal: controller.signal,
      });

      if (!response.ok) throw new Error(`Apollo HTTP ${response.status}`);

      const data   = await response.json() as { person?: ApolloPerson };
      const person = data.person;
      if (!person) return null;

      const locationParts = [person.city, person.state, person.country].filter(Boolean);
      const sizeNum       = person.organization?.estimated_num_employees;
      const sizeBand      = sizeNum
        ? sizeNum < 10   ? '1-10'
        : sizeNum < 50   ? '11-50'
        : sizeNum < 200  ? '51-200'
        : sizeNum < 1000 ? '201-1000'
        : '1000+'
        : null;

      return {
        company:  person.organization?.name ?? null,
        title:    person.title ?? null,
        size:     sizeBand,
        location: locationParts.length > 0 ? locationParts.join(', ') : null,
        linkedin: person.linkedin_url ?? null,
        industry: person.organization?.industry ?? null,
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  private async extractIntent(lead: Lead, apollo: ApolloEnrichment): Promise<IntentResult> {
    const systemPrompt = `You analyze inbound demo requests for Tempo Books, a Canadian SaaS bookkeeping platform. Extract intent, urgency, and qualification from the lead's submitted information. Respond with ONLY valid JSON, no preamble.`;

    const userPrompt = `Analyze this demo request.

<lead_data>
Name: ${lead.first_name} ${lead.last_name}
Email: ${lead.email}
Title (form): ${lead.title ?? '(not provided)'}
Title (enriched): ${apollo.title ?? '(not available)'}
Company (form): ${lead.company ?? '(not provided)'}
Company (enriched): ${apollo.company ?? '(not available)'}
Company size (enriched): ${apollo.size ?? '(not available)'}
Industry (enriched): ${apollo.industry ?? '(not available)'}
Message: ${lead.notes ?? '(no message)'}
UTM source: ${lead.utm_source ?? '(none)'}
UTM campaign: ${lead.utm_campaign ?? '(none)'}
</lead_data>

Return ONLY this JSON:
{
  "intent": "demo" | "pricing" | "info" | "support" | "unknown",
  "urgency": "immediate" | "30days" | "exploring" | "unknown",
  "qualified": true | false,
  "summary": "<one sentence describing what they want>"
}`;

    const raw = await this.llmService.complete(systemPrompt, userPrompt);
    return this.parseJson<IntentResult>(raw, {
      intent: 'unknown', urgency: 'unknown', qualified: false,
      summary: 'Could not parse intent from message.',
    });
  }

  private async scoreLead(
    lead: Lead,
    apollo: ApolloEnrichment,
    intent: IntentResult,
  ): Promise<ScoreResult> {
    const systemPrompt = `You are a sales qualification expert for Tempo Books, a Canadian bookkeeping SaaS targeting freelancers, SMBs, and accounting firms. Score inbound leads 1-10 on likelihood to convert to paying customer within 60 days. Weight: urgency 40%, company fit 30%, qualification 30%. A score of 8+ means call within 1 hour. Respond with ONLY valid JSON.`;

    const userPrompt = `Score this lead.

<lead>
Name: ${lead.first_name} ${lead.last_name}
Email: ${lead.email}
Title: ${apollo.title ?? lead.title ?? 'Unknown'}
Company: ${apollo.company ?? lead.company ?? 'Unknown'}
Company size: ${apollo.size ?? 'Unknown'}
Location: ${apollo.location ?? 'Unknown'}
Industry: ${apollo.industry ?? 'Unknown'}
Intent: ${intent.intent}
Urgency: ${intent.urgency}
Qualified: ${intent.qualified}
Summary: ${intent.summary}
Message: ${lead.notes ?? '(no message)'}
</lead>

Return ONLY this JSON:
{
  "score": <integer 1-10>,
  "reason": "<one sentence explaining the score>",
  "recommended_action": "<call within 1 hour | email within 24h | nurture sequence | disqualify>",
  "drafted_reply": "<a 4-sentence personalized first-touch reply from Ade at Tempo Books. Reference the company specifically. Propose a 15-min call. End with: 'Book a time: https://adeehinmidu.com/book'>"
}`;

    const raw = await this.llmService.complete(systemPrompt, userPrompt);
    return this.parseJson<ScoreResult>(raw, {
      score:              5,
      reason:             'Could not parse score from AI response - manual review needed.',
      recommended_action: 'email within 24h',
      drafted_reply:      'Hi - thanks for reaching out about Tempo Books. I would love to learn more about your bookkeeping needs. Could we book 15 minutes? Book a time: https://adeehinmidu.com/book',
    });
  }

  private parseJson<T>(raw: string, fallback: T): T {
    try {
      const clean = raw.replace(/```json|```/g, '').trim();
      return JSON.parse(clean) as T;
    } catch {
      this.logger.warn('Failed to parse JSON from Claude - returning fallback');
      return fallback;
    }
  }

  private async sendEmailAlert(lead: Lead, result: ScoreResult): Promise<void> {
    const to = this.configService.get<string>('LEAD_ALERT_EMAIL') ?? 'hello@gettempo.ca';
    const cc = this.configService.get<string>('LEAD_ALERT_EMAIL_CC');
    await this.mailer.send('admin_hot_lead_alert', to, {
      name: `${lead.first_name} ${lead.last_name}`.trim() || lead.email,
      email: lead.email,
      company: lead.enriched_company ?? lead.company ?? undefined,
      title: lead.enriched_title ?? lead.title ?? undefined,
      size: lead.enriched_size ?? undefined,
      location: lead.enriched_location ?? undefined,
      intent: lead.intent ? `${lead.intent} / ${lead.urgency ?? '-'}` : undefined,
      score: result.score,
      reason: result.reason,
      action: result.recommended_action,
      draftedReply: result.drafted_reply,
      source: lead.source,
      adminUrl: `${this.mailer.adminUrl()}/growth/leads`,
    }, { trigger: 'lead.scored', cc: cc ? [cc] : undefined });
  }

  private async sendSmsAlert(lead: Lead, result: ScoreResult): Promise<void> {
    const sid   = this.configService.get<string>('TWILIO_ACCOUNT_SID');
    const token = this.configService.get<string>('TWILIO_AUTH_TOKEN');
    const from  = this.configService.get<string>('TWILIO_FROM_NUMBER');
    const to    = this.configService.get<string>('LEAD_ALERT_SMS_TO');

    if (!sid || !token || !from || !to) {
      this.logger.warn('Twilio not fully configured - skipping SMS alert');
      return;
    }

    const twilioModule = await import('twilio');
    const twilioClient = twilioModule.default(sid, token);
    const company      = (lead.enriched_company ?? lead.company ?? 'Unknown').substring(0, 30);
    const action       = result.recommended_action.substring(0, 40);
    const body         = `[HOT] ${result.score}/10 - ${lead.first_name} ${lead.last_name} @ ${company}. ${action}`;

    await twilioClient.messages.create({ from, to, body: body.substring(0, 160) });
  }
}
