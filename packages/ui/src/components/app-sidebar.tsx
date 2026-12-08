"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { useId, useState, type ComponentType, type ReactNode } from "react";
import { cn } from "../lib/utils";

export type NavigationItem = {
  rotulo: string;
  href: string;
  icone?: ReactNode;
  afterGroups?: boolean;
};
export type NavigationGroup = {
  rotulo: string;
  icone?: ReactNode;
  items: NavigationItem[];
  groups?: NavigationGroup[];
  collapsible?: boolean;
  defaultOpen?: boolean;
};

type SidebarLinkProps = {
  href: string;
  className: string;
  children: ReactNode;
  "aria-current"?: "page";
  onClick?: () => void;
};

type SidebarProps = {
  groups: NavigationGroup[];
  currentPath?: string;
  onNavigate?: () => void;
  linkComponent?: ComponentType<SidebarLinkProps>;
  footer?: (onNavigate?: () => void) => ReactNode;
};

function containsPath(
  group: NavigationGroup,
  path: string | undefined,
): boolean {
  return (
    group.items.some((item) => item.href === path) ||
    Boolean(group.groups?.some((child) => containsPath(child, path)))
  );
}

function NavigationSection({
  group,
  depth,
  currentPath,
  onNavigate,
  linkComponent: Link,
}: Omit<SidebarProps, "groups"> & { group: NavigationGroup; depth: number }) {
  const id = useId();
  const [open, setOpen] = useState<boolean>();
  const active = containsPath(group, currentPath);
  const expanded =
    !group.collapsible || (open ?? (active || group.defaultOpen));
  const Heading = depth === 0 ? "h2" : depth === 1 ? "h3" : "h4";
  const LinkElement = Link ?? "a";
  const Chevron = expanded ? ChevronDown : ChevronRight;

  function renderItems(items: NavigationItem[]) {
    return (
      items.length > 0 && (
        <ul className="grid gap-0.5">
          {items.map((item) => {
            const isCurrent = item.href === currentPath;
            return (
              <li key={item.href}>
                <LinkElement
                  href={item.href}
                  aria-current={isCurrent ? "page" : undefined}
                  onClick={onNavigate}
                  className={cn(
                    "flex min-h-11 items-center gap-2 rounded-md px-3 py-1.5 text-sm lg:min-h-8 lg:text-xs",
                    isCurrent
                      ? "bg-accent font-semibold text-accent-foreground"
                      : "hover:bg-muted hover:text-foreground",
                  )}
                >
                  {item.icone && (
                    <span
                      aria-hidden="true"
                      className="shrink-0 [&_svg]:size-4"
                    >
                      {item.icone}
                    </span>
                  )}
                  {item.rotulo}
                </LinkElement>
              </li>
            );
          })}
        </ul>
      )
    );
  }

  return (
    <section>
      <Heading className="text-xs font-semibold">
        {group.collapsible ? (
          <button
            type="button"
            aria-expanded={Boolean(expanded)}
            aria-controls={id}
            onClick={() => setOpen(!expanded)}
            className={cn(
              "flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 text-left hover:bg-muted lg:min-h-8",
              active && "text-primary-action",
            )}
          >
            <span className="flex items-center gap-2">
              {group.icone && (
                <span aria-hidden="true" className="shrink-0">
                  {group.icone}
                </span>
              )}
              {group.rotulo}
            </span>
            <Chevron aria-hidden="true" size={14} />
          </button>
        ) : (
          <span className="block px-3 pb-1">{group.rotulo}</span>
        )}
      </Heading>
      <div
        id={id}
        hidden={!expanded}
        className={cn(
          expanded && "grid gap-1",
          group.collapsible && "ml-2 mt-1 border-l border-border pl-1",
        )}
      >
        {renderItems(group.items.filter((item) => !item.afterGroups))}
        {group.groups?.map((child) => (
          <NavigationSection
            key={child.rotulo}
            group={child}
            depth={depth + 1}
            currentPath={currentPath}
            onNavigate={onNavigate}
            linkComponent={Link}
          />
        ))}
        {renderItems(group.items.filter((item) => item.afterGroups))}
      </div>
    </section>
  );
}

export function AppSidebar({ groups, footer, ...props }: SidebarProps) {
  return (
    <nav aria-label="Menu principal" className="grid gap-1.5">
      {groups.map((group) => (
        <NavigationSection
          key={group.rotulo}
          group={group}
          depth={0}
          {...props}
        />
      ))}
      {footer?.(props.onNavigate)}
    </nav>
  );
}
