import { Injectable, Logger } from '@nestjs/common';
import { LlmService } from '../ai/services/llm.service';

export interface AiMerchantInput {
  key: string;
  display: string;
  samples: { description: string; amount: number }[];
}

export interface AiMerchantAnswer {
  account_id: string | null;
  personal_category_id: string | null;
  is_personal: boolean | null;
  confidence: 'high' | 'medium' | 'low';
  reasoning: string;
}

export interface AiContext {
  ledger: boolean;
  accounts: { id: string; code: string; name: string; type: string }[];
  categories: { id: string; name: string }[];
  /** The business's own past choices: merchant → account/category name. */
  examples: { merchant: string; choice: string }[];
}

/** Up to this many merchants per AI call (one AI-cap unit per call). */
export const AI_BATCH_SIZE = 50;

/**
 * Phase 40.8 — batched AI: one call classifies up to 50 unknown merchants,
 * using the business's own past choices as examples.
 */
@Injectable()
export class AutopilotAiService {
  private readonly logger = new Logger(AutopilotAiService.name);

  constructor(private readonly llm: LlmService) {}

  buildPrompt(merchants: AiMerchantInput[], ctx: AiContext): { system: string; user: string } {
    const system = `You are a bookkeeping assistant for Canadian small businesses and households.
You sort bank transactions by merchant. Answer with ONLY valid JSON, no markdown.`;

    const options = ctx.ledger
      ? `Accounts (code | name | type):\n${ctx.accounts.map((a) => `${a.code} | ${a.name} | ${a.type}`).join('\n')}`
      : `Spending categories:\n${ctx.categories.map((c) => c.name).join('\n')}`;

    const examples = ctx.examples.length
      ? `This business's own past choices (follow them for similar merchants):\n${ctx.examples
          .slice(0, 40)
          .map((e) => `${e.merchant} -> ${e.choice}`)
          .join('\n')}`
      : 'No past choices yet.';

    const list = merchants
      .map((m, i) => {
        const s = m.samples.slice(0, 3).map((x) => `"${x.description.slice(0, 80)}" ${x.amount}`).join('; ');
        return `${i + 1}. ${m.display} — ${s}`;
      })
      .join('\n');

    const answerShape = ctx.ledger
      ? `{"n": <number>, "code": "<account code or null>", "personal": <true|false|null>, "confidence": "high"|"medium"|"low", "why": "<short reason>"}`
      : `{"n": <number>, "category": "<category name or null>", "confidence": "high"|"medium"|"low", "why": "<short reason>"}`;

    const user = `${options}

${examples}

Amounts: negative = money out, positive = money in.
Merchants to sort:
${list}

Reply with a JSON array, one object per merchant:
[${answerShape}, ...]
Use null when unsure. "personal": true means the owner's personal spending.`;
    return { system, user };
  }

  parse(raw: string, merchants: AiMerchantInput[], ctx: AiContext): Map<string, AiMerchantAnswer> {
    const out = new Map<string, AiMerchantAnswer>();
    let arr: any[];
    try {
      const clean = raw.replace(/```json|```/g, '').trim();
      const start = clean.indexOf('[');
      const end = clean.lastIndexOf(']');
      arr = JSON.parse(start >= 0 && end > start ? clean.slice(start, end + 1) : clean);
      if (!Array.isArray(arr)) return out;
    } catch {
      return out;
    }
    for (const item of arr) {
      const idx = Number(item?.n) - 1;
      const m = merchants[idx];
      if (!m) continue;
      const confidence = ['high', 'medium', 'low'].includes(item.confidence) ? item.confidence : 'low';
      if (ctx.ledger) {
        const acct = ctx.accounts.find((a) => a.code === String(item.code ?? ''));
        out.set(m.key, {
          account_id: acct?.id ?? null,
          personal_category_id: null,
          is_personal: typeof item.personal === 'boolean' ? item.personal : null,
          confidence,
          reasoning: String(item.why ?? '').slice(0, 300),
        });
      } else {
        const name = String(item.category ?? '').toLowerCase().trim();
        const cat = ctx.categories.find((c) => c.name.toLowerCase().trim() === name);
        out.set(m.key, {
          account_id: null,
          personal_category_id: cat?.id ?? null,
          is_personal: true,
          confidence,
          reasoning: String(item.why ?? '').slice(0, 300),
        });
      }
    }
    return out;
  }

  /** One AI call for up to AI_BATCH_SIZE merchants. Throws on LLM failure. */
  async classifyBatch(merchants: AiMerchantInput[], ctx: AiContext): Promise<Map<string, AiMerchantAnswer>> {
    const batch = merchants.slice(0, AI_BATCH_SIZE);
    const { system, user } = this.buildPrompt(batch, ctx);
    const raw = await this.llm.complete(system, user);
    const parsed = this.parse(raw, batch, ctx);
    this.logger.log(`AI sorted ${parsed.size}/${batch.length} merchants in one call`);
    return parsed;
  }
}
