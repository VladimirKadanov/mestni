import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from './Link';
import { SideNav } from './SideNav';

export interface SideItem {
  href: string;
  label: string;
  icon: LucideIcon;
  current: boolean;
  /** Waiting for an answer. */
  count?: number;
}

/** Pages that belong together: their menu at the side (a row to swipe on a phone) and the open one. */
export function Shell({ title, label, items, children }: { title: ReactNode; label: string; items: SideItem[]; children: ReactNode }) {
  return (
    <div className="wrap shell">
      <div className="side">
        <p className="side-title">{title}</p>
        <SideNav label={label}>
          {items.map(({ href, label: text, icon: Icon, current, count }) => (
            <Link key={href} href={href} aria-current={current ? 'page' : undefined}>
              <Icon size={20} aria-hidden />
              {text}
              {count ? <span className="count">{count}</span> : null}
            </Link>
          ))}
        </SideNav>
      </div>
      <div className="stack-lg">{children}</div>
    </div>
  );
}
