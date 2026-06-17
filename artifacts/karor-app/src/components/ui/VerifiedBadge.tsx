/**
 * VerifiedBadge — blue checkmark shown next to verified users.
 * Displayed automatically once a user completes OTP verification.
 */
import { cn } from "@/lib/utils";

interface VerifiedBadgeProps {
  className?: string;
  size?: "sm" | "md" | "lg";
}

const sizes = {
  sm: "w-3.5 h-3.5",
  md: "w-4 h-4",
  lg: "w-5 h-5",
} as const;

export function VerifiedBadge({ className, size = "md" }: VerifiedBadgeProps) {
  return (
    <span
      title="Verified account"
      aria-label="Verified"
      className={cn("inline-flex items-center justify-center flex-shrink-0", sizes[size], className)}
    >
      {/* Twitter / X-style blue circle with white check */}
      <svg viewBox="0 0 22 22" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
        <circle cx="11" cy="11" r="11" fill="#1D9BF0" />
        <path
          d="M6.5 11.5L9.5 14.5L15.5 8"
          stroke="white"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
