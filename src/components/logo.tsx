import { cn } from "@/lib/utils";

export function Logo({ className, companyName }: { className?: string, companyName?: string }) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
       <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-6 w-6 text-primary"
      >
        <rect width="18" height="18" x="3" y="3" rx="2" />
        <path d="M7 8h10" />
        <path d="M7 12h10" />
        <path d="M7 16h10" />
      </svg>
      <h1 className="text-xl font-bold text-center">{companyName || "Sistema de Administraciones Agropecuarias"}</h1>
    </div>
  );
}
