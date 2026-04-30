import { cn } from "@/lib/utils";

export default function AdminPageFrame(props: {
  children: React.ReactNode;
  /** Extra classes applied to the full-bleed background wrapper */
  className?: string;
  /** Extra classes applied to the inner white container */
  containerClassName?: string;
}) {
  return (
    // Full-bleed background inside DashboardLayout's padded <main>
    <div
      className={cn(
        "-m-4 md:-m-8 w-auto min-h-[100dvh] bg-[#0b0b0c] px-1 sm:px-2 lg:px-3 py-2 sm:py-1",
        props.className
      )}
    >
      <div className="max-w-7xl mx-auto min-w-0">
        <div className="rounded-[26px] sm:rounded-[34px] bg-black p-1 shadow-[0_18px_60px_rgba(0,0,0,0.55)] min-w-0">
          <div
            className={cn(
              "rounded-[22px] sm:rounded-[28px] border border-border/80 bg-card shadow-sm p-4 sm:p-6 min-w-0",
              props.containerClassName
            )}
          >
            {props.children}
          </div>
        </div>
      </div>
    </div>
  );
}

