import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LlmService, LlmMessage } from './llm.service';
import { JournalLine } from '../../entities/journal-line.entity';
import { AiChatDto, ChatMessageDto } from '../dto/ai.dto';
import { screenGuideFor, PLAN_LABEL, type SetupProgress } from '@tempo/core';
import { OnboardingService } from '../../onboarding/onboarding.service';

export interface ChatResponse {
  reply: string;
  messages: ChatMessageDto[];
}

@Injectable()
export class ChatService {
  constructor(
    private readonly llmService: LlmService,
    @InjectRepository(JournalLine)
    private readonly journalLineRepo: Repository<JournalLine>,
    private readonly onboarding: OnboardingService,
  ) {}

  async chat(dto: AiChatDto): Promise<ChatResponse> {
    const { businessId, messages, startDate, endDate } = dto;

    // Build a financial summary to give the AI relevant context
    const [financialContext, progress] = await Promise.all([
      this.buildFinancialContext(businessId, startDate, endDate),
      this.onboarding.progress(businessId).catch(() => null),
    ]);

    const systemPrompt = `You are Ask Tempo, the friendly assistant inside Tempo Books, bookkeeping for Canadian/US small businesses and households.
You have access to the business's financial data summarised below. Answer questions about their finances accurately and concisely, in plain, simple words.
If you cannot answer from the data provided, say so clearly rather than guessing.
Do not make up numbers. Always reference the data provided.

${buildSetupContext(progress)}

${financialContext}`;

    // Convert to LlmMessage format
    const llmMessages: LlmMessage[] = messages.map(m => ({
      role: m.role,
      content: m.content,
    }));

    const reply = await this.llmService.completeWithHistory(systemPrompt, llmMessages);

    // Return the updated conversation with the assistant's reply appended
    return {
      reply,
      messages: [
        ...messages,
        { role: 'assistant', content: reply },
      ],
    };
  }

  private async buildFinancialContext(
    businessId: string,
    startDate?: string,
    endDate?: string,
  ): Promise<string> {
    const start = startDate ?? new Date(new Date().getFullYear(), 0, 1).toISOString().split('T')[0];
    const end = endDate ?? new Date().toISOString().split('T')[0];

    // Revenue/expense summary by account
    const rows = await this.journalLineRepo
      .createQueryBuilder('jl')
      .select('a.name', 'account_name')
      .addSelect('a.account_type', 'account_type')
      .addSelect('SUM(jl.debit_amount)', 'total_debits')
      .addSelect('SUM(jl.credit_amount)', 'total_credits')
      .innerJoin('jl.journalEntry', 'je')
      .innerJoin('jl.account', 'a')
      .where('jl.business_id = :businessId', { businessId })
      .andWhere("je.status = 'posted'")
      .andWhere('je.entry_date >= :start', { start })
      .andWhere('je.entry_date <= :end', { end })
      .groupBy('a.name')
      .addGroupBy('a.account_type')
      .orderBy('a.account_type', 'ASC')
      .getRawMany();

    if (rows.length === 0) {
      return `Financial context: No posted transactions found for the period ${start} to ${end}.`;
    }

    const lines = rows.map(r => {
      const debits = parseFloat(r.total_debits) || 0;
      const credits = parseFloat(r.total_credits) || 0;
      return `  ${r.account_type.toUpperCase()} | ${r.account_name} | Debits: $${debits.toFixed(2)} | Credits: $${credits.toFixed(2)}`;
    }).join('\n');

    return `FINANCIAL SUMMARY for period ${start} to ${end}:\n${lines}`;
  }
}

/**
 * Phase 40.10 — setup progress and the screen guide, so Ask Tempo can answer
 * "What should I do next?" and "How do I send an invoice?" with a link to the
 * exact screen. Only real progress is used; sample data is never included.
 */
const LINE_BREAK = `
`;

export function buildSetupContext(p: SetupProgress | null): string {
  const guide = screenGuideFor(p?.plan ?? null).map((g) => `  - ${g.task}: [open](${g.href})`).join(LINE_BREAK);
  const rules = `HOW TO ANSWER "HOW DO I" AND "WHAT NEXT" QUESTIONS:
- Link to the exact screen with a markdown link using the relative path below, e.g. [Connect bank](/banks?setup=connect_bank).
- Only use paths from this list. Never invent a path. If a task is not in the list, it is not on this plan: say so kindly.
- Keep it to one or two short sentences plus the link.
SCREENS ON THIS PLAN:
${guide}`;
  if (!p) return rules;
  const lines = p.steps.map((s) => `  - [${s.done ? 'done' : 'open'}] ${s.title}${s.optional ? ' (optional)' : ''}: [${s.cta}](${s.href})`).join(LINE_BREAK);
  const next = p.next ? p.steps.find((s) => s.id === p.next) : null;
  return `PLAN: ${PLAN_LABEL[p.plan]}
GETTING STARTED CHECKLIST (${p.done} of ${p.total} done${p.complete ? ', all set' : ''}):
${lines}
${next ? `"What should I do next?" -> ${next.title}: ${next.why} Link: [${next.cta}](${next.href})` : 'Setup is complete. For "what next", suggest reviewing transactions waiting at [Transactions](/transactions#review).'}

${rules}`;
}
