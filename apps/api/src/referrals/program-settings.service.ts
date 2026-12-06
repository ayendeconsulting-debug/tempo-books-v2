import { Injectable } from '@nestjs/common';
import { IntegrationsService } from '../integrations/integrations.service';
import { normalizeProgram, type ProgramSettings } from './referral-rules';

const KEY = 'referral_program';

/** Phase 40.9 D — referral program settings (admin, Referrals, Program). Stored as plain JSON. */
@Injectable()
export class ProgramSettingsService {
  constructor(private readonly integrations: IntegrationsService) {}

  async get(): Promise<ProgramSettings> {
    const raw = await this.integrations.getState(KEY);
    try {
      return normalizeProgram(raw ? JSON.parse(raw) : null);
    } catch {
      return normalizeProgram(null);
    }
  }

  async set(patch: Partial<ProgramSettings>): Promise<ProgramSettings> {
    const next = normalizeProgram({ ...(await this.get()), ...(patch ?? {}) });
    await this.integrations.setState(KEY, JSON.stringify(next));
    return next;
  }
}
