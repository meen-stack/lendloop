"use client";

import Link from "next/link";
import { useToday } from "@/lib/useToday";
import { SignInButton } from "@clerk/nextjs";
import { Authenticated, Unauthenticated, useQuery } from "convex/react";
import { ArrowRight } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { TopBar } from "@/components/TopBar";
import { Skeletons } from "@/components/Bits";
import { CATEGORY_LABEL } from "@/lib/format";

function Ring({ names, count }: { names: string[]; count?: number }) {
  const words = (names.length ? names : Object.values(CATEGORY_LABEL)).slice(0, 14);
  const text = Array(Math.max(1, Math.ceil(10 / words.length))).fill(words.join("  ·  ")).join("  ·  ") + "  ·  ";
  return (
    <div className="ring" aria-hidden="true">
      <svg viewBox="0 0 300 300">
        <defs>
          <path id="loop" d="M150,150 m-128,0 a128,128 0 1,1 256,0 a128,128 0 1,1 -256,0" />
        </defs>
        <circle className="track" cx="150" cy="150" r="146" />
        <g className="spin">
          <text>
            <textPath href="#loop" textLength="800" lengthAdjust="spacing">{text}</textPath>
          </text>
        </g>
      </svg>
      <div className="core">
        <b>{count ?? "·"}</b>
        <span>{count === 1 ? "tool" : "tools"} free today</span>
      </div>
    </div>
  );
}

export default function Home() {
  const today = useToday();
  const tools = useQuery(api.tools.publicList, today ? { today } : "skip");

  return (
    <>
      <TopBar />
      <section className="hero">
        <div className="in">
          <div>
            <p className="mono">A tool library for your street</p>
            <h1 style={{ marginTop: 18 }}>
              Borrow what you need. <mark>Lend</mark> what you don&apos;t.
            </h1>
            <p className="lead">The drill you use twice a year can be the one your neighbour needs today.</p>
            <div className="acts">
              <Unauthenticated>
                <SignInButton mode="modal" forceRedirectUrl="/board">
                  <button className="btn">
                    Sign in to lend or borrow <ArrowRight size={16} />
                  </button>
                </SignInButton>
              </Unauthenticated>
              <Authenticated>
                <Link className="btn" href="/board">
                  Open the board <ArrowRight size={16} />
                </Link>
              </Authenticated>
              <a className="btn ghost" href="#shelf">See the shelf</a>
            </div>
          </div>
          <Ring names={(tools ?? []).map((t) => t.name)} count={tools?.length} />
        </div>
      </section>

      <section className="sec" id="shelf">
        <div className="in">
          <div className="sec-head">
            <h2>On the shelf</h2>
            <span className="mono">Read only · sign in to borrow</span>
          </div>
          {tools === undefined ? (
            <Skeletons n={8} />
          ) : tools.length === 0 ? (
            <div className="empty">Nothing listed yet. Be the first to lend something.</div>
          ) : (
            <div className="tags mini">
              {tools.map((t, i) => (
                <article className="tag mini" key={`${t.name}-${i}`}>
                  <div className="body">
                    <span className="cat">{CATEGORY_LABEL[t.category]}</span>
                    <h3>{t.name}</h3>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <footer className="foot-note">
        <div className="in">
          <span>LendLoop</span>
          <span>Built by Damian Olaiya</span>
        </div>
      </footer>
    </>
  );
}
