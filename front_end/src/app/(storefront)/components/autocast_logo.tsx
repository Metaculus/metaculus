import { FC, SVGProps } from "react";

const AutocastLogo: FC<SVGProps<SVGSVGElement>> = (props) => (
  <svg
    viewBox="16 15 68 72"
    fill="none"
    stroke="currentColor"
    strokeWidth={8}
    strokeLinejoin="round"
    xmlns="http://www.w3.org/2000/svg"
    {...props}
  >
    <path d="M30 84 L42 52 A9 9 0 0 1 58 52 L70 84" />
    <path d="M27 34 A29 29 0 0 1 73 34" />
  </svg>
);

export default AutocastLogo;
