/**
 * Kit de interface (copiado do Litoral Reservas v2) — poucos componentes, bem feitos, usados em todo lugar.
 */
import * as React from "react";
import * as DialogP from "@radix-ui/react-dialog";
import * as DropdownP from "@radix-ui/react-dropdown-menu";
import * as PopoverP from "@radix-ui/react-popover";
import { Loader2, X, AlertTriangle, Inbox } from "lucide-react";
import { cn } from "@/lib/cn";

// ── Botão
type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline" | "dark";
type ButtonSize = "sm" | "md" | "lg" | "icon";
const BTN: Record<ButtonVariant, string> = {
  primary: "btn-principal bg-gradient-to-b from-brand-600 to-brand-700 text-white shadow-[0_1px_0_rgba(255,255,255,.15)_inset,0_6px_14px_-6px_rgba(13,96,125,.6)] hover:from-brand-700 hover:to-brand-800 active:scale-[.98]",
  dark: "bg-ink text-canvas hover:opacity-90 shadow-sm active:scale-[.98]",
  secondary: "bg-canvas text-ink hover:bg-surface",
  outline: "bg-surface text-ink border border-line hover:border-ink hover:shadow-card active:scale-[.98]",
  ghost: "text-ink hover:bg-canvas",
  danger: "bg-coral-600 text-white hover:bg-coral-700 shadow-sm active:scale-[.98]",
};
const SIZE: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-sm rounded-botao gap-1.5",
  md: "h-11 px-5 text-sm rounded-botao gap-2",
  lg: "h-12 px-7 text-base rounded-botao gap-2",
  icon: "h-11 w-11 rounded-botao",
};
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ variant = "primary", size = "md", loading, className, children, disabled, type = "button", ...rest }, ref) => (
  <button ref={ref} type={type} disabled={disabled || loading}
    className={cn("inline-flex shrink-0 select-none items-center justify-center font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50", BTN[variant], SIZE[size], className)} {...rest}>
    {loading && <Loader2 className="h-4 w-4 animate-spin" />}
    {children}
  </button>
));
Button.displayName = "Button";

// ── Campos
const field = "w-full rounded-2xl border border-line bg-surface px-4 text-[15px] text-ink placeholder:text-ink-soft transition focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:bg-canvas disabled:text-ink-muted";
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(field, "h-12", className)} {...p} />
));
Input.displayName = "Input";
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(field, "min-h-[96px] py-2.5 leading-relaxed", className)} {...p} />
));
Textarea.displayName = "Textarea";
const CHEVRON = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%235b6875' stroke-width='2'><path d='m4 6 4 4 4-4'/></svg>")`;
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, style, ...p }, ref) => (
  <select ref={ref} className={cn(field, "h-12 appearance-none [background-position:right_14px_center] [background-repeat:no-repeat] pr-10", className)} style={{ backgroundImage: CHEVRON, ...style }} {...p}>{children}</select>
));
Select.displayName = "Select";

export function Field({ label, hint, error, children, className }: { label?: React.ReactNode; hint?: React.ReactNode; error?: string | null; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      {label && <span className="label">{label}</span>}
      {children}
      {error ? <span className="mt-1 block text-xs font-medium text-coral-600">{error}</span> : hint ? <span className="hint block">{hint}</span> : null}
    </label>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: React.ReactNode; description?: React.ReactNode; disabled?: boolean }) {
  return (
    <label className={cn("flex cursor-pointer items-start justify-between gap-4", disabled && "cursor-not-allowed opacity-60")}>
      {(label || description) && (
        <span className="min-w-0">
          {label && <span className="block text-sm font-medium">{label}</span>}
          {description && <span className="mt-0.5 block text-xs text-ink-muted">{description}</span>}
        </span>
      )}
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cn("relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors", checked ? "bg-brand-600" : "bg-ink-soft/50")}>
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-0.5")} />
      </button>
    </label>
  );
}

// ── Exibição
export function Badge({ className, children, tone = "bg-surface text-ink-muted ring-line" }: { className?: string; children: React.ReactNode; tone?: string }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset", tone, className)}>{children}</span>;
}

export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("card", className)} {...p}>{children}</div>;
}

export function SectionTitle({ title, action, subtitle, className }: { title: React.ReactNode; action?: React.ReactNode; subtitle?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex flex-wrap items-end justify-between gap-3", className)}>
      <div className="min-w-[45%] flex-1">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  // explicação comprida não ocupa a tela: fica atrás do "?"
  const longa = typeof subtitle === "string" && subtitle.length > 60;
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-7">
      <div className="min-w-0">
        <div className="flex items-center gap-2"><h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">{title}</h1>
          {longa && <Popover><PopoverTrigger asChild><button type="button" aria-label="Como funciona esta tela" className="grid h-7 w-7 place-items-center rounded-full border border-line text-xs font-semibold text-ink-muted hover:text-ink">?</button></PopoverTrigger><PopoverContent className="w-80 text-sm text-ink-muted" align="start">{subtitle}</PopoverContent></Popover>}</div>
        {subtitle && !longa && <p className="mt-1 text-[15px] text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-5 w-5 animate-spin text-brand-600", className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-surface", className)} />;
}

export function Empty({ icon: Icon = Inbox, title, children, action }: { icon?: React.ComponentType<{ className?: string }>; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-line bg-canvas/40 px-6 py-14 text-center">
      <Icon className="mb-3 h-8 w-8 text-ink-soft" />
      <p className="font-semibold">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-ink-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Erro de carregamento com botão de tentar de novo (nunca tela vazia fingindo que não há dados). */
export function LoadError({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-3xl border border-coral-900 bg-coral-950 p-5 text-sm text-coral-700">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="flex-1">
        <p className="font-semibold">Não foi possível carregar.</p>
        <p className="mt-0.5">{(error as Error)?.message}</p>
      </div>
      {retry && <Button size="sm" variant="outline" onClick={retry}>Tentar de novo</Button>}
    </div>
  );
}

export function Avatar({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  const ini = name.replace(/^(Airbnb|Booking|Vrbo|Direto)\s*-\s*/i, "").split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join("") || "?";
  if (src) return <img src={src} alt="" className={cn("h-10 w-10 shrink-0 rounded-full object-cover", className)} />;
  return <span className={cn("inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800", className)}>{ini}</span>;
}

export function Stat({ label, value, sub, icon: Icon, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; className?: string }) {
  return (
    <div className={cn("card p-4", className)}>
      <div className="flex items-center justify-between text-sm text-ink-muted">
        <span>{label}</span>
        {Icon && <Icon className="h-4 w-4" />}
      </div>
      <div className="mt-1.5 text-2xl font-bold tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-ink-muted">{sub}</div>}
    </div>
  );
}

// ── Abas simples (segmentadas)
export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { value: T; label: React.ReactNode; count?: number }[]; className?: string }) {
  return (
    <div className={cn("scroll-x -mx-4 px-4 sm:mx-0 sm:px-0", className)}>
      <div className="inline-flex gap-1 rounded-botao border border-line bg-canvas p-1">
        {items.map((i) => (
          <button key={i.value} type="button" onClick={() => onChange(i.value)}
            className={cn("flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition",
              value === i.value ? "bg-surface text-ink shadow-card" : "text-ink-muted hover:text-ink")}>
            {i.label}
            {i.count != null && i.count > 0 && <span className={cn("rounded-full px-1.5 text-[11px]", value === i.value ? "bg-brand-100 text-brand-800" : "bg-surface text-ink-muted")}>{i.count}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Diálogo / painel lateral (no celular vira folha de baixo)
export function Dialog({ open, onOpenChange, title, description, children, footer, size = "md", side = false }: {
  open: boolean; onOpenChange: (v: boolean) => void; title: React.ReactNode; description?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl"; side?: boolean;
}) {
  const w = { sm: "sm:max-w-md", md: "sm:max-w-lg", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl" }[size];
  return (
    <DialogP.Root open={open} onOpenChange={onOpenChange}>
      <DialogP.Portal>
        <DialogP.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <DialogP.Content
          className={cn("fixed z-50 flex max-h-[92dvh] w-full flex-col bg-surface shadow-pop focus:outline-none data-[state=open]:animate-fade-in",
            "inset-x-0 bottom-0 rounded-t-4xl",
            side ? "sm:inset-y-2 sm:left-auto sm:right-2 sm:max-h-none sm:rounded-4xl" : "sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-4xl",
            w)}>
          <div className="flex items-start justify-between gap-4 border-b border-line px-4 py-4 sm:px-7 sm:py-5">
            <span aria-hidden className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-surface sm:hidden" />
            <div className="min-w-0">
              <DialogP.Title className="text-lg font-semibold tracking-tight">{title}</DialogP.Title>
              {description ? <DialogP.Description className="mt-0.5 text-sm text-ink-muted">{description}</DialogP.Description> : <DialogP.Description className="sr-only">{typeof title === "string" ? title : ""}</DialogP.Description>}
            </div>
            <DialogP.Close className="-mr-2 rounded-full p-2 text-ink-muted hover:bg-canvas" aria-label="Fechar"><X className="h-5 w-5" /></DialogP.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-7 sm:py-6">{children}</div>
          {footer && <div className="safe-bottom flex flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-3 sm:px-7 sm:py-4">{footer}</div>}
        </DialogP.Content>
      </DialogP.Portal>
    </DialogP.Root>
  );
}

// ── Menu suspenso
export const Menu = DropdownP.Root;
export const MenuTrigger = DropdownP.Trigger;
export function MenuContent({ children, align = "end", className }: { children: React.ReactNode; align?: "start" | "end" | "center"; className?: string }) {
  return (
    <DropdownP.Portal>
      <DropdownP.Content align={align} sideOffset={8} className={cn("z-50 min-w-[240px] rounded-3xl border border-line bg-surface p-2 shadow-pop data-[state=open]:animate-fade-in", className)}>
        {children}
      </DropdownP.Content>
    </DropdownP.Portal>
  );
}
export function MenuItem({ children, onSelect, danger, icon: Icon }: { children: React.ReactNode; onSelect?: () => void; danger?: boolean; icon?: React.ComponentType<{ className?: string }> }) {
  return (
    <DropdownP.Item onSelect={onSelect} className={cn("flex cursor-pointer select-none items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm outline-none data-[highlighted]:bg-canvas", danger && "text-coral-600")}>
      {Icon && <Icon className="h-4 w-4 text-ink-muted" />}
      {children}
    </DropdownP.Item>
  );
}
export const MenuSeparator = () => <DropdownP.Separator className="my-1 h-px bg-line" />;
export const MenuLabel = ({ children }: { children: React.ReactNode }) => <DropdownP.Label className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">{children}</DropdownP.Label>;

// ── Popover
export const Popover = PopoverP.Root;
export const PopoverTrigger = PopoverP.Trigger;
export function PopoverContent({ children, className, align = "start" }: { children: React.ReactNode; className?: string; align?: "start" | "end" | "center" }) {
  return (
    <PopoverP.Portal>
      <PopoverP.Content align={align} sideOffset={8} collisionPadding={12} className={cn("z-50 rounded-3xl border border-line bg-surface p-4 shadow-pop data-[state=open]:animate-fade-in", className)}>
        {children}
      </PopoverP.Content>
    </PopoverP.Portal>
  );
}
export const PopoverClose = PopoverP.Close;

// ── Contador (hóspedes, pets)
export function Stepper({ value, onChange, min = 0, max = 30, label, sub }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string; sub?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <div className="font-medium">{label}</div>
        {sub && <div className="text-sm text-ink-muted">{sub}</div>}
      </div>
      <div className="flex items-center gap-3">
        <button type="button" aria-label={`Menos ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-lg leading-none text-ink-muted hover:border-ink disabled:opacity-30">−</button>
        <span className="w-5 text-center font-medium tabular-nums">{value}</span>
        <button type="button" aria-label={`Mais ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-lg leading-none text-ink-muted hover:border-ink disabled:opacity-30">+</button>
      </div>
    </div>
  );
}
