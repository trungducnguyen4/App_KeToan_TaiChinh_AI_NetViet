import type { AppProps } from "next/app";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { getAccessToken, supabase } from "../lib/supabase";
import "../styles/globals.css";

const API_ORIGIN_PREFIX = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";

function installAuthFetchInterceptor() {
  if (typeof window === "undefined") return;
  const win = window as unknown as { __dauduaFetchPatched?: boolean };
  if (win.__dauduaFetchPatched) return;
  win.__dauduaFetchPatched = true;

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    if (urlStr.startsWith(API_ORIGIN_PREFIX) || urlStr.includes("localhost:4000/api")) {
      const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
      if (!headers.has("Authorization")) {
        const token = await getAccessToken();
        if (token) {
          headers.set("Authorization", `Bearer ${token}`);
        }
      }
      return originalFetch(input, { ...init, headers });
    }

    return originalFetch(input, init);
  };
}

if (typeof window !== "undefined") {
  installAuthFetchInterceptor();
}

export default function App({ Component, pageProps }: AppProps) {
  const router = useRouter();
  const isLoginPage = router.pathname === "/login";
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => {
    installAuthFetchInterceptor();

    supabase.auth.getSession().then(({ data }) => {
      if (!data.session && !isLoginPage) {
        void router.replace("/login");
      } else {
        setSessionReady(true);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session && router.pathname !== "/login") {
        setSessionReady(false);
        void router.replace("/login");
      } else if (session) {
        setSessionReady(true);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [router, isLoginPage]);

  if (!isLoginPage && !sessionReady) {
    return null;
  }

  return <Component {...pageProps} />;
}
