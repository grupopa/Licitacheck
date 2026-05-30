import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "bg-primary-600 text-white hover:bg-primary-700 active:translate-y-0.5 shadow-sm hover:shadow-md",
        secondary:
          "bg-gray-100 text-gray-900 hover:bg-gray-200 active:translate-y-0.5 shadow-sm",
        outline:
          "border border-gray-300 text-gray-700 hover:bg-gray-50 active:translate-y-0.5 shadow-sm",
        ghost: "text-gray-600 hover:bg-gray-100 active:translate-y-0.5",
        destructive:
          "bg-danger-600 text-white hover:bg-danger-700 active:translate-y-0.5 shadow-sm hover:shadow-md",
        success:
          "bg-success-600 text-white hover:bg-success-700 active:translate-y-0.5 shadow-sm hover:shadow-md",
        warning:
          "bg-warning-500 text-white hover:bg-warning-600 active:translate-y-0.5 shadow-sm hover:shadow-md"
      },
      size: {
        default: "h-10 px-4 py-2 text-sm",
        sm: "h-8 px-3 text-xs",
        lg: "h-12 px-6 text-base",
        icon: "h-10 w-10 p-0"
      }
    },
    defaultVariants: {
      variant: "default",
      size: "default"
    }
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
