import type { ReactNode } from "react";

/**
 * HEADERS-v1 (foundation only; pages migrate to it in a later phase): a section title with an optional one-line description and actions.
 * Renders a real heading (h2 by default, h3 for a sub-section). The uppercase micro-label style stays for eyebrows and field labels.
 */
export default function SectionHeading({
  title, description, actions, as: Tag = "h2", id, className = "",
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  as?: "h2" | "h3";
  id?: string;
  className?: string;
}) {
  return (
    <div data-section-heading className={`flex flex-wrap items-end justify-between gap-x-4 gap-y-2 ${className}`.trim()}>
      <div className="min-w-0 max-w-2xl flex-1 basis-60">
        <Tag id={id} className={`break-words font-semibold tracking-tight ${Tag === "h2" ? "text-xl" : "text-lg"}`}>{title}</Tag>
        {description && <p className="mt-1 text-sm leading-relaxed text-text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 max-sm:w-full">{actions}</div>}
    </div>
  );
}
