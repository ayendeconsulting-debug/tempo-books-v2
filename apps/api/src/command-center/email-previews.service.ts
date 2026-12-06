import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EMAILS, listEmails, sampleProps, type EmailId } from '@tempo/emails';
import { ClerkAdminLookup } from '../admin/console/clerk-admin';
import { MailerService } from './mailer.service';

/** Phase 40.9 — admin "Email previews" gallery: every code email with sample data. */
@Injectable()
export class EmailPreviewsService {
  constructor(private readonly mailer: MailerService, private readonly clerk: ClerkAdminLookup) {}

  list() {
    return listEmails();
  }

  private id(raw: string): EmailId {
    if (!(raw in EMAILS)) throw new NotFoundException('Unknown email');
    return raw as EmailId;
  }

  async preview(raw: string) {
    const id = this.id(raw);
    const r = await this.mailer.render(id, sampleProps(id) as never, 'preview@example.com', {
      unsubscribeCategory: EMAILS[id].category === 'marketing' ? 'tips' : undefined,
    });
    return { id, subject: r.subject, preview: r.preview, html: r.html, text: r.text, category: r.category, sample: sampleProps(id) };
  }

  async adminEmail(userId?: string): Promise<string | null> {
    if (!userId) return null;
    const u = await this.clerk.getUser(userId);
    return u?.email ?? null;
  }

  /** Test-send with sample data, to the signed-in admin only. */
  async sendTest(raw: string, userId: string) {
    const id = this.id(raw);
    const to = await this.adminEmail(userId);
    if (!to) throw new BadRequestException('Could not find your email address.');
    const r = await this.mailer.send(id, to, sampleProps(id) as never, { trigger: 'admin:test_send' });
    return { ...r, to };
  }
}
