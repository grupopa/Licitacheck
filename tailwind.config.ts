import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}"
  ],
  theme: {
    container: {
      center: true,
      padding: "1.25rem",
      screens: {
        "2xl": "1280px"
      }
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        warm: '#f5f0eb',
        teal: '#14b8a6',

        brand: {
          50: "hsl(221 83% 97%)",
          100: "hsl(221 83% 93%)",
          200: "hsl(221 83% 88%)",
          300: "hsl(221 83% 74%)",
          400: "hsl(221 83% 60%)",
          500: "hsl(221 83% 53%)",
          600: "hsl(221 83% 46%)",
          700: "hsl(221 83% 36%)",
          800: "hsl(221 83% 28%)",
          900: "hsl(221 83% 21%)",
        },

        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
          50: "hsl(221 83% 97%)",
          100: "hsl(221 83% 93%)",
          200: "hsl(221 83% 88%)",
          300: "hsl(221 83% 74%)",
          400: "hsl(221 83% 60%)",
          500: "hsl(221 83% 53%)",
          600: "hsl(221 83% 46%)",
          700: "hsl(221 83% 36%)",
          800: "hsl(221 83% 28%)",
          900: "hsl(221 83% 21%)"
        },

        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))"
        },

        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))"
        },

        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))"
        },

        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))"
        },

        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))"
        },

        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))"
        },

        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
          50: "hsl(142 76% 97%)",
          100: "hsl(142 76% 90%)",
          200: "hsl(142 76% 80%)",
          300: "hsl(142 76% 65%)",
          400: "hsl(142 76% 48%)",
          500: "hsl(142 76% 36%)",
          600: "hsl(142 76% 28%)",
          700: "hsl(142 76% 21%)",
          800: "hsl(142 76% 16%)",
          900: "hsl(142 76% 12%)"
        },

        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
          50: "hsl(38 92% 97%)",
          100: "hsl(38 92% 90%)",
          200: "hsl(38 92% 80%)",
          300: "hsl(38 92% 65%)",
          400: "hsl(38 92% 52%)",
          500: "hsl(38 92% 40%)",
          600: "hsl(38 92% 32%)",
          700: "hsl(38 92% 24%)",
          800: "hsl(38 92% 18%)",
          900: "hsl(38 92% 14%)"
        },

        danger: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
          50: "hsl(0 72% 97%)",
          100: "hsl(0 72% 93%)",
          200: "hsl(0 72% 88%)",
          300: "hsl(0 72% 74%)",
          400: "hsl(0 72% 60%)",
          500: "hsl(0 72% 51%)",
          600: "hsl(0 72% 42%)",
          700: "hsl(0 72% 32%)",
          800: "hsl(0 72% 24%)",
          900: "hsl(0 72% 18%)"
        },

        gray: {
          50: "#F9FAFB",
          100: "#F3F4F6",
          200: "#E5E7EB",
          300: "#D1D5DB",
          400: "#9CA3AF",
          500: "#6B7280",
          600: "#4B5563",
          700: "#374151",
          800: "#1F2937",
          900: "#111827"
        },

        slate: {
          50: "#F8FAFC",
          100: "#F1F5F9",
          200: "#E2E8F0",
          300: "#CBD5E1",
          400: "#94A3B8",
          500: "#64748B",
          600: "#475569",
          700: "#334155",
          800: "#1E293B",
          900: "#0F172A"
        }
      },

      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)"
      },

      fontFamily: {
        sans: [
          "var(--font-sans)",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Arial",
          "sans-serif"
        ],
        display: [
          "var(--font-display)",
          "system-ui",
          "sans-serif"
        ]
      },

      fontSize: {
        xs: ["12px", "16px"],
        sm: ["14px", "20px"],
        base: ["16px", "24px"],
        lg: ["18px", "26px"],
        xl: ["20px", "28px"],
        "2xl": ["24px", "32px"],
        "3xl": ["30px", "38px"],
        "4xl": ["36px", "44px"]
      },

      spacing: {
        "18": "4.5rem",
        "22": "5.5rem",
        "26": "6.5rem"
      },

      boxShadow: {
        soft: "0 20px 60px -35px rgba(15, 23, 42, 0.55)"
      },

      backgroundImage: {
        grid:
          "linear-gradient(to right, rgba(148, 163, 184, 0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.12) 1px, transparent 1px)"
      },

      animation: {
        "fade-in": "fade-in 0.4s ease-out",
        "slide-up": "slide-up 0.5s ease-out",
        "scroll": "animate-scroll 30s linear infinite"
      },

      keyframes: {
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" }
        },
        "animate-scroll": {
          "0%": { transform: "translateX(0)" },
          "100%": { transform: "translateX(-50%)" }
        },
        "slide-up": {
          "0%": { opacity: "0", transform: "translateY(10px)" },
          "100%": { opacity: "1", transform: "translateY(0)" }
        }
      }
    }
  },
  plugins: [tailwindcssAnimate]
};

export default config;