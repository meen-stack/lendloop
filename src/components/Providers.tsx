"use client";

import { ReactNode, useEffect } from "react";
import { ConvexReactClient, useConvexAuth, useMutation } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useAuth } from "@clerk/nextjs";
import { api } from "../../convex/_generated/api";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
const convex = url ? new ConvexReactClient(url) : null;

/** Creates or refreshes the signed in user's row as soon as Convex accepts the token. */
function SyncUser() {
  const { isAuthenticated } = useConvexAuth();
  const sync = useMutation(api.users.sync);
  useEffect(() => {
    if (isAuthenticated) void sync();
  }, [isAuthenticated, sync]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  if (!convex) {
    return (
      <main className="setup">
        <p className="mono">Setup needed</p>
        <h1>Add NEXT_PUBLIC_CONVEX_URL to .env.local</h1>
        <p>Run <code>npx convex dev</code> once and it is written for you.</p>
      </main>
    );
  }
  return (
    <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
      <SyncUser />
      {children}
    </ConvexProviderWithClerk>
  );
}
