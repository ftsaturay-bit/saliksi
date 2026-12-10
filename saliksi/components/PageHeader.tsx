import type { ReactNode } from "react";

/**
 * The header every main page uses: an icon tile beside the page title and a one-line
 * description, left-aligned. `action` sits on the right (below the title on phones).
 * The icon should match the page's icon in the sidebar.
 */
export default function PageHeader({
  icon,
  title,
  description,
  action,
  className = "mb-10",
}: {
  icon: ReactNode;
  title: string;
  description: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between ${className}`}>
      <div className="flex min-w-0 items-center gap-5">
        <div
          className="hidden shrink-0 rounded-3xl border border-[#521118]/10 bg-[#521118]/10 p-4 text-[#521118] shadow-sm sm:block [&>svg]:h-8 [&>svg]:w-8"
          aria-hidden="true"
        >
          {icon}
        </div>
        <div className="min-w-0">
          <h1 className="page-title">{title}</h1>
          <p className="mt-1 text-base font-medium text-[#521118]/70 sm:text-lg [text-wrap:pretty]">{description}</p>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}
