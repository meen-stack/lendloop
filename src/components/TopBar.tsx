"use client";

import Link from "next/link";
import { SignInButton, UserButton } from "@clerk/nextjs";
import { Authenticated, AuthLoading, Unauthenticated } from "convex/react";
import { Brand } from "./Brand";
import { ModeToggle } from "./ModeToggle";

export function TopBar({ onBoard = false }: { onBoard?: boolean }) {
  return (
    <header className="bar">
      <div className="in">
        <Brand />
        <ModeToggle />
        <Unauthenticated>
          <SignInButton mode="modal" forceRedirectUrl="/board">
            <button className="btn sm">Sign in</button>
          </SignInButton>
        </Unauthenticated>
        <Authenticated>
          {!onBoard && (
            <Link href="/board" className="btn sm">
              Open the board
            </Link>
          )}
          <UserButton />
        </Authenticated>
        <AuthLoading>
          <span style={{ width: 32 }} />
        </AuthLoading>
      </div>
    </header>
  );
}
