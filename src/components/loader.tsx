import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export default function Loader({ className }: { className?: string }) {
  return (
    <div className={cn("flex h-screen items-center justify-center", className)}>
      <Loader2 className="h-16 w-16 animate-spin text-primary" />
    </div>
  );
}
