import { FC } from "react";

import cn from "@/utils/core/cn";

type IconProps = { className?: string };

export const LongArrowIcon: FC<IconProps & { direction: "left" | "right" }> = ({
  direction,
  className,
}) => (
  <svg
    viewBox="0 0 256 256"
    aria-hidden
    className={cn("fill-current", className)}
  >
    <path
      d={
        direction === "left"
          ? "M224,128a8,8,0,0,1-8,8H59.31l58.35,58.34a8,8,0,0,1-11.32,11.32l-72-72a8,8,0,0,1,0-11.32l72-72a8,8,0,0,1,11.32,11.32L59.31,120H216A8,8,0,0,1,224,128Z"
          : "M221.66,133.66l-72,72a8,8,0,0,1-11.32-11.32L196.69,136H40a8,8,0,0,1,0-16H196.69L138.34,61.66a8,8,0,0,1,11.32-11.32l72,72A8,8,0,0,1,221.66,133.66Z"
      }
    />
  </svg>
);

export const OpenIcon: FC<IconProps> = ({ className }) => (
  <svg
    viewBox="0 0 256 256"
    aria-hidden
    className={cn("fill-current", className)}
  >
    <path d="M200,64V168a8,8,0,0,1-16,0V83.31L69.66,197.66a8,8,0,0,1-11.32-11.32L172.69,72H88a8,8,0,0,1,0-16H192A8,8,0,0,1,200,64Z" />
  </svg>
);

export const CloseIcon: FC<IconProps> = ({ className }) => (
  <svg
    viewBox="0 0 256 256"
    aria-hidden
    className={cn("fill-current", className)}
  >
    <path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z" />
  </svg>
);

export const VoteUpIcon: FC<IconProps> = ({ className }) => (
  <svg
    viewBox="0 0 10 10"
    aria-hidden
    className={cn("fill-current", className)}
  >
    <path d="M5 1.5 9 7.5H1z" />
  </svg>
);
