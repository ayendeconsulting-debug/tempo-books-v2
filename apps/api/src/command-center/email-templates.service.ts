import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { blockVariables, renderBlocks, validateBlocks, type Block, type Vars } from '@tempo/emails';
import { EmailTemplate } from './email-template.entity';
import { MailerService, type SendResult } from './mailer.service';

const CATEGORIES = ['tips', 'broadcasts', 'partnership', 'cold'] as const;
type Category = (typeof CATEGORIES)[number];

export interface CreateTemplateDto {
  name: string;
  description?: string;
  subject: string;
  preview?: string;
  blocks: Block[];
  category?: Category;
  from_email?: string;
  from_name?: string;
}

export type UpdateTemplateDto = Partial<Omit<CreateTemplateDto, 'name'>> & { is_active?: boolean };

/** Sample values so previews never show empty {{variables}}. */
export const SAMPLE_VARS: Vars = {
  first_name: 'Amara', last_name: 'Okafor', business_name: 'Okafor Design Studio', company: 'Okafor Design Studio',
  plan_name: 'Pro', limit_name: 'invoices', dashboard_url: 'https://gettempo.ca/partner-dashboard',
};

/**
 * Phase 40.9 — marketing templates are block lists rendered in the shared
 * layout. Archived pre-40.9 HTML templates are listed read-only.
 */
@Injectable()
export class EmailTemplatesService {
  constructor(
    @InjectRepository(EmailTemplate)
    private readonly repo: Repository<EmailTemplate>,
    private readonly mailer: MailerService,
  ) {}

  findAll(includeArchived = false): Promise<EmailTemplate[]> {
    return this.repo.find({
      where: includeArchived ? {} : { archived_at: IsNull() },
      order: { created_at: 'DESC' },
    });
  }

  async findOne(id: string): Promise<EmailTemplate> {
    const template = await this.repo.findOne({ where: { id } });
    if (!template) throw new NotFoundException('Template not found');
    return template;
  }

  findByKey(key: string): Promise<EmailTemplate | null> {
    return this.repo.findOne({ where: { key, archived_at: IsNull() } });
  }

  /** A template that can actually be sent. */
  async findSendable(id: string): Promise<EmailTemplate> {
    const t = await this.findOne(id);
    if (t.archived_at || !t.blocks?.length) throw new BadRequestException('This template is archived (old layout) and cannot be sent.');
    if (!t.is_active) throw new BadRequestException('Template is turned off. Turn it on first.');
    if (t.needs_approval) throw new BadRequestException('This template has unapproved copy. A person must approve it first.');
    return t;
  }

  private check(dto: Partial<CreateTemplateDto>) {
    if (dto.blocks !== undefined) {
      const err = validateBlocks(dto.blocks);
      if (err) throw new BadRequestException(err);
    }
    if (dto.category !== undefined && !CATEGORIES.includes(dto.category)) throw new BadRequestException('Unknown category.');
    if (dto.subject !== undefined && (!dto.subject.trim() || dto.subject.length > 200)) throw new BadRequestException('Subject is required (200 characters max).');
  }

  /** needsApproval: AI-drafted copy; it can't be sent until a person approves it. */
  async create(dto: CreateTemplateDto, actor?: string, opts: { needsApproval?: boolean } = {}): Promise<EmailTemplate> {
    const name = (dto.name ?? '').trim();
    if (!/^[a-z0-9_]{3,80}$/.test(name)) throw new BadRequestException('Name: 3-80 lowercase letters, numbers or underscores.');
    this.check(dto);
    if (!dto.blocks) throw new BadRequestException('Add at least one block.');
    if (await this.repo.findOne({ where: { name } })) throw new ConflictException(`Template name "${name}" already exists`);
    return this.repo.save(this.repo.create({
      name,
      description: dto.description?.trim() || null,
      subject: dto.subject.trim(),
      preview: dto.preview?.trim() || null,
      blocks: dto.blocks,
      category: dto.category ?? 'tips',
      variables: blockVariables(dto.blocks, dto.subject),
      from_email: dto.from_email?.trim() || 'hello@gettempo.ca',
      from_name: dto.from_name?.trim() || 'Tempo Books',
      is_active: true,
      needs_approval: !!opts.needsApproval,
      approved_at: opts.needsApproval ? null : new Date(),
      approved_by: opts.needsApproval ? null : actor ?? null,
      version: 1,
    }));
  }

  async update(id: string, dto: UpdateTemplateDto, actor?: string): Promise<EmailTemplate> {
    const t = await this.findOne(id);
    if (t.archived_at) throw new BadRequestException('Archived templates are read only. Create a new template instead.');
    this.check(dto);
    const contentChanged = ['subject', 'preview', 'blocks', 'from_email', 'from_name'].some((k) => (dto as any)[k] !== undefined);
    if (dto.subject !== undefined) t.subject = dto.subject.trim();
    if (dto.preview !== undefined) t.preview = dto.preview?.trim() || null;
    if (dto.blocks !== undefined) t.blocks = dto.blocks;
    if (dto.category !== undefined) t.category = dto.category;
    if (dto.description !== undefined) t.description = dto.description?.trim() || null as any;
    if (dto.from_email !== undefined) t.from_email = dto.from_email.trim();
    if (dto.from_name !== undefined) t.from_name = dto.from_name.trim();
    if (dto.is_active !== undefined) t.is_active = dto.is_active;
    if (contentChanged) {
      t.version += 1;
      t.variables = blockVariables(t.blocks ?? [], t.subject);
      // A person saving copy in the editor is the approval.
      t.needs_approval = false;
      t.approved_at = new Date();
      t.approved_by = actor ?? null;
    }
    return this.repo.save(t);
  }

  async approve(id: string, actor: string): Promise<EmailTemplate> {
    const t = await this.findOne(id);
    t.needs_approval = false;
    t.approved_at = new Date();
    t.approved_by = actor;
    return this.repo.save(t);
  }

  async setActive(id: string, active: boolean): Promise<{ success: boolean }> {
    const t = await this.findOne(id);
    if (t.archived_at && active) throw new BadRequestException('Archived templates cannot be turned on.');
    t.is_active = active;
    await this.repo.save(t);
    return { success: true };
  }

  async hardDelete(id: string): Promise<{ success: boolean }> {
    const template = await this.findOne(id);
    await this.repo.remove(template);
    return { success: true };
  }

  /** Preview saved template or unsaved editor content (blocks given). */
  async preview(input: { id?: string; subject?: string; preview?: string; blocks?: Block[]; vars?: Vars }) {
    let subject = input.subject ?? '';
    let preview = input.preview ?? '';
    let blocks = input.blocks;
    if (input.id) {
      const t = await this.findOne(input.id);
      if (t.archived_at || !t.blocks) {
        return { subject: t.subject, html: t.html_body ?? '', text: '', archived: true };
      }
      subject = input.subject ?? t.subject;
      preview = input.preview ?? t.preview ?? '';
      blocks = input.blocks ?? t.blocks;
    }
    const err = validateBlocks(blocks);
    if (err) throw new BadRequestException(err);
    const r = await renderBlocks(
      { subject, preview, blocks: blocks!, vars: { app_url: this.mailer.appUrl(), ...SAMPLE_VARS, ...(input.vars ?? {}) } },
      { brand: this.mailer.brand(), unsubscribeUrl: `${this.mailer.appUrl()}/unsubscribe?token=preview` },
    );
    return { subject: r.subject, html: r.html, text: r.text, archived: false };
  }

  /** Send a saved template to the admin's own address. */
  async sendTest(id: string, to: string, vars: Vars = {}): Promise<SendResult> {
    const t = await this.findOne(id);
    if (t.archived_at || !t.blocks?.length) throw new BadRequestException('Archived templates cannot be sent.');
    return this.mailer.sendBlocks(t.name, to, { ...t, subject: `[Test] ${t.subject}`, blocks: t.blocks }, { ...SAMPLE_VARS, ...vars }, {
      trigger: 'admin:test_send', unsubscribeCategory: t.category,
    });
  }
}
