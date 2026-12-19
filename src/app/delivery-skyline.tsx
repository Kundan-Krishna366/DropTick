import { Bike, House, Warehouse } from "lucide-react";

const stops = [
  { name: "Warehouse", icon: Warehouse, position: "left-[16%] top-[39%]" },
  { name: "In transit", icon: Bike, position: "left-1/2 top-[63%]" },
  { name: "Doorstep", icon: House, position: "left-[84%] top-[32%]" },
];

export default function DeliverySkyline() {
  return (
    <div aria-hidden="true" className="relative h-[clamp(180px,30dvh,420px)] text-muted">
      <svg viewBox="0 0 1440 300" preserveAspectRatio="none" className="absolute size-full">
        <defs>
          <pattern id="windows" width="8" height="8" patternUnits="userSpaceOnUse">
            <rect width="5.5" height="5.5" fill="currentColor" />
          </pattern>
          <linearGradient id="haze" x2="0" y2="1">
            <stop stopColor="white" />
            <stop offset="1" stopColor="#333" />
          </linearGradient>
          <mask id="fade">
            <rect width="1440" height="300" fill="url(#haze)" />
          </mask>
        </defs>
        <g fill="url(#windows)" mask="url(#fade)">
          <path
            opacity=".25"
            d="M0 32h80v64h56V72h48v56h104v32h112v-32h56v56h96v32h112v-16h120v16h88v-56h80v24h64v-48h80v16h72V96h64v40h72V56h64v32h32V32h40v280H0Z"
          />
          <path
            opacity=".52"
            d="M0 120h40V72h64v96h80v-16h40v40h96v-16h48v56h128v-16h80v40h144v-24h72v16h168v-48h56v16h96v-32h48v32h32v-48h112v-48h48V80h48v80h40v160H0Z"
          />
        </g>
        <path
          d="M-4 60C110 55 138 112 230.4 117S380 86 492 134S618 203 720 189S855 109 971 129S1110 138 1209.6 96S1344 82 1444 20"
          fill="none"
          stroke="var(--color-warning)"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {stops.map(({ name, icon: Icon, position }) => (
        <div
          key={name}
          className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center ${position}`}
        >
          <span className="absolute bottom-full mb-3 bg-canvas px-1 text-base sm:bg-transparent tracking-wider whitespace-nowrap text-ink uppercase sm:text-lg">
            {name}
          </span>
          <div className="rounded-full border border-warning bg-canvas p-2 text-warning sm:p-3">
            <Icon size={19} />
          </div>
        </div>
      ))}
    </div>
  );
}
