import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-colors',
  {
    variants: {
      variant: {
        default:
          'bg-primary-light text-primary',
        success:
          'bg-success-light text-success',
        business:
          'bg-primary-light text-primary',
        personal:
          'bg-muted text-text-secondary',
        secondary:
          'bg-muted text-muted-foreground',
        destructive:
          'bg-danger-light text-danger',
        warning:
          'bg-warning-light text-warning',
        info:
          'bg-info-light text-info',
        outline:
          'border border-border text-muted-foreground',
        // Transaction status badges
        pending:
          'bg-warning-light text-warning',
        classified:
          'bg-primary-light text-primary',
        posted:
          'bg-muted text-muted-foreground',
        review:
          'bg-info-light text-info',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
