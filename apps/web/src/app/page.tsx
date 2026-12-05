import type { Metadata } from 'next';
import { MarketingNav } from '@/components/marketing-nav';
import { MarketingFooter } from '@/components/marketing-footer';
import { MarketingThemeEnforcer } from '@/components/marketing-theme-enforcer';
import { ProductPreview } from '@/components/marketing/product-preview';
import { PlanCards } from '@/components/marketing/plan-cards';
import {
  ClosingCta, Container, FeatureRows, HowItWorks, PrimaryLink, SecondaryLink, SectionHeading, SecurityStrip,
} from '@/components/marketing/sections';
import { CTA_LABEL, CTA_NOTE, signUpHref } from '@/components/marketing/content';

export const metadata: Metadata = {
  title: 'Tempo Books: clean books every month, not just at tax time',
  description:
    'Bookkeeping for Canadians. Connect your bank, confirm what Tempo sorts for you, and get HST/GST figures and reports your accountant can file from.',
};

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-card">
      <MarketingThemeEnforcer />
      <MarketingNav />

      <main id="main" className="flex-1">
        {/* Hero */}
        <section aria-label="Introduction" className="bg-background">
          <Container className="grid grid-cols-1 items-center gap-12 py-14 sm:py-[72px] lg:grid-cols-[1fr_1.05fr] lg:gap-14 lg:pb-20">
            <div className="min-w-0">
              <p className="mb-5 inline-block rounded-full bg-primary-light px-3 py-1.5 text-[13px] text-primary-hover">
                Built in Canada for HST/GST and CRA filing
              </p>
              <h1 className="text-display font-bold text-foreground text-balance">
                Clean books every month, not just at tax time.
              </h1>
              <p className="mt-5 max-w-[520px] text-[17px] leading-relaxed text-text-secondary sm:text-lg">
                Connect your bank, confirm what Tempo sorts for you, and get reports your accountant can file from.
                One calm place for your money, whether it&apos;s personal, mixed or all business.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <PrimaryLink href={signUpHref()}>{CTA_LABEL}</PrimaryLink>
                <SecondaryLink href="/pricing">See pricing</SecondaryLink>
              </div>
              <p className="mt-4 text-[13px] text-muted-foreground">{CTA_NOTE}</p>
            </div>
            <ProductPreview />
          </Container>
        </section>

        <SecurityStrip />

        {/* Plans */}
        <section aria-labelledby="plans-heading" className="bg-card">
          <Container className="py-16 sm:py-[88px]">
            <div id="plans-heading">
              <SectionHeading
                title="Pick the plan that matches how you earn."
                intro="Prices in Canadian dollars. Pay yearly and get two months free. Move up any time and your history comes with you."
              />
            </div>
            <div className="mt-10">
              <PlanCards />
            </div>
          </Container>
        </section>

        <HowItWorks />
        <FeatureRows />
        <ClosingCta />
      </main>

      <MarketingFooter />
    </div>
  );
}
