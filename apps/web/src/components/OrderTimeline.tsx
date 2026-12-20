"use client";

const STEPS = [
  { key: "PENDING", label: "Placed" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "RELAY_PENDING", label: "Mesh Relay" },
  { key: "DELIVERED", label: "Delivered" },
] as const;

function getStepIndex(status: string): number {
  switch (status) {
    case "DELIVERED":
      return 3;
    case "RELAY_PENDING":
      return 2;
    case "CONFIRMED":
      return 1;
    default:
      return 0;
  }
}

export function OrderTimeline({ status }: { status: string }) {
  const activeIndex = getStepIndex(status);

  return (
    <div
      className="mt-3 flex items-center gap-1"
      aria-label={`Order progress: ${STEPS[activeIndex].label}`}
    >
      {STEPS.map((step, idx) => {
        const done = idx <= activeIndex;
        const isRelay = step.key === "RELAY_PENDING" && status === "RELAY_PENDING";
        return (
          <div key={step.key} className="flex flex-1 items-center last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <span
                className={`h-2.5 w-2.5 rounded-full transition-colors duration-150 ${
                  isRelay
                    ? "bg-[#C8552E] ring-2 ring-[#FDF1EC]"
                    : done
                      ? "bg-[#0F5C4D]"
                      : "bg-[#E2E8E5]"
                }`}
              />
              <span
                className={`whitespace-nowrap text-[10px] font-semibold ${
                  isRelay
                    ? "text-[#9A3D1E]"
                    : done
                      ? "text-[#0F5C4D]"
                      : "text-[#6B7280]"
                }`}
              >
                {step.label}
              </span>
            </div>
            {idx < STEPS.length - 1 && (
              <div
                className={`mx-1 mb-4 h-0.5 flex-1 rounded-full ${
                  idx < activeIndex ? "bg-[#0F5C4D]" : "bg-[#E2E8E5]"
                }`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
