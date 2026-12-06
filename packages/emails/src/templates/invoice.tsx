import * as React from 'react';
import { Button, Callout, DataTable, Details, H1, P } from '../layout';
import { defineEmail } from '../types';

export interface InvoiceLine { description: string; quantity: number | string; unitPrice: string; lineTotal: string }
export interface CustomerInvoiceProps {
  businessName: string; clientName: string; invoiceNumber: string;
  issueDate: string; dueDate: string; total: string; currency?: string;
  lines: InvoiceLine[]; notes?: string; payUrl?: string;
  variant: 'new' | 'reminder' | 'overdue'; daysUntilDue?: number;
}

export const customerInvoice = defineEmail<CustomerInvoiceProps>({
  id: 'customer_invoice',
  name: 'Invoice to a customer',
  description: "A business's invoice to its own client, plus the 3-day reminder and overdue notice.",
  category: 'transactional',
  audience: "Our customers' clients",
  trigger: 'Invoice sent, recurring invoice, or daily reminder check',
  subject: (p) => p.variant === 'overdue' ? `Overdue: invoice ${p.invoiceNumber} from ${p.businessName}`
    : p.variant === 'reminder' ? `Reminder: invoice ${p.invoiceNumber} from ${p.businessName} is due soon`
    : `Invoice ${p.invoiceNumber} from ${p.businessName}`,
  preview: (p) => `${p.total} due ${p.dueDate}.`,
  body: (p) => (
    <>
      {p.variant === 'overdue' ? <Callout tone="danger">This invoice is overdue. Please arrange payment as soon as you can.</Callout> : null}
      {p.variant === 'reminder' ? <Callout tone="warning">Friendly reminder: this invoice is due in {p.daysUntilDue ?? 3} day{p.daysUntilDue === 1 ? '' : 's'}.</Callout> : null}
      <H1>Invoice {p.invoiceNumber}</H1>
      <P>Hi {p.clientName}, here is your invoice from <strong>{p.businessName}</strong>.</P>
      <Details rows={[['Amount due', p.total], ['Due date', p.dueDate], ['Issued', p.issueDate]]} />
      <DataTable head={['Item', 'Qty', 'Price', 'Total']} alignRight={[1, 2, 3]}
        rows={p.lines.map((l) => [l.description, String(l.quantity), l.unitPrice, l.lineTotal])} />
      {p.notes ? <P muted small>{p.notes}</P> : null}
      {p.payUrl ? <Button href={p.payUrl}>Pay {p.total}</Button> : <P>Please pay using the details agreed with {p.businessName}.</P>}
    </>
  ),
  sample: {
    businessName: 'Okafor Design Studio', clientName: 'Maple Leaf Bakery', invoiceNumber: 'INV-1042',
    issueDate: 'Dec 1, 2026', dueDate: 'Dec 31, 2026', total: '$1,695.00',
    lines: [
      { description: 'Brand refresh, phase 2', quantity: 1, unitPrice: '$1,200.00', lineTotal: '$1,200.00' },
      { description: 'Menu design', quantity: 3, unitPrice: '$110.00', lineTotal: '$330.00' },
      { description: 'HST (13%)', quantity: 1, unitPrice: '$165.00', lineTotal: '$165.00' },
    ],
    notes: 'Thank you for your business.', payUrl: 'https://buy.stripe.com/sample', variant: 'new',
  },
});
