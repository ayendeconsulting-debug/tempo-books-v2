import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { STARTER_TEMPLATES, blockVariables } from '@tempo/emails';
import { EmailTemplate } from './email-template.entity';

/**
 * Phase 40.9 — seeds the small starter set of block templates (by key)
 * once. Existing rows are never overwritten, so admin edits stick.
 * Account emails (welcome, receipts, dunning...) live in code in
 * packages/emails and are not templates.
 */
@Injectable()
export class TemplateSeedService implements OnModuleInit {
  private readonly logger = new Logger(TemplateSeedService.name);

  constructor(
    @InjectRepository(EmailTemplate)
    private readonly repo: Repository<EmailTemplate>,
  ) {}

  async onModuleInit(): Promise<void> {
    let created = 0;
    try {
      for (const t of STARTER_TEMPLATES) {
        const byKey = await this.repo.findOne({ where: { key: t.key } });
        if (byKey) continue;
        // A pre-40.9 row may already use the name; keep it archived and pick a free name.
        const nameTaken = await this.repo.findOne({ where: { name: t.key } });
        await this.repo.save(this.repo.create({
          key: t.key,
          name: nameTaken ? `${t.key}_v2` : t.key,
          description: `${t.name}. ${t.description}`.slice(0, 255),
          subject: t.subject,
          preview: t.preview,
          blocks: t.blocks,
          category: t.category,
          variables: blockVariables(t.blocks, t.subject),
          from_email: t.category === 'partnership' || t.category === 'cold' ? 'ade.ehinmidu@gettempo.ca' : 'hello@gettempo.ca',
          from_name: t.category === 'cold' ? 'Ade at Tempo Books' : 'Tempo Books',
          is_active: true,
          approved_at: new Date(),
          approved_by: 'starter set',
          version: 1,
        }));
        created++;
      }
      this.logger.log(created ? `Starter email templates: ${created} created` : `Starter email templates: all ${STARTER_TEMPLATES.length} present`);
    } catch (err) {
      this.logger.error(`Starter template seed failed: ${(err as Error).message}`);
    }
  }
}
