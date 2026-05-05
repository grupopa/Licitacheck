"use client";

type GreetingBannerProps = {
  userName: string;
};

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function GreetingBanner({ userName }: GreetingBannerProps) {
  const firstName = userName.split(" ")[0];
  const greeting = getGreeting();

  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-2xl font-semibold text-[#0A2540] dark:text-foreground">
        {greeting}, {firstName} 👋
      </h1>
      <p className="text-sm text-[#64748B]">
        Aqui está um resumo das suas licitações hoje.
      </p>
    </div>
  );
}
