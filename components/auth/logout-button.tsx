"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";

export function LogoutButton({
  variant = "outline",
  className
}: {
  variant?: "default" | "outline" | "secondary";
  className?: string;
}) {
  const router = useRouter();

  return (
    <Button
      variant={variant}
      className={className}
      onClick={async () => {
        await fetch("/api/auth/logout", {
          method: "POST"
        });

        router.push("/login");
        router.refresh();
      }}
    >
      <span className="inline-flex items-center gap-2">
        <LogOut className="h-4 w-4" />
        Sair
      </span>
    </Button>
  );
}
