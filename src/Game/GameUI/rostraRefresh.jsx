/*! Open Historia — Rostra's empty feed and its Refresh © 2026 Nicholas Krol, AGPL-3.0-or-later (see LICENSE). */
// A time skip no longer writes Rostra's posts: they are written when the player
// opens Rostra, ONE AI request (AI/gameplay.js generateRostraPosts), once for
// each round, and only while no skip is running and the game has social media
// (useRostraOnOpen). If that request fails the feed shows why with a Refresh
// to try again, and the empty feed's Refresh ("if there are no posts, it should
// say refresh page with a refresh button to generate them", the owner,
// 2026-11-03) is the same button.
//
// Kept apart from social.jsx, which asks no model of its own; Search's place
// feeds use the same button (rostraSearch.jsx).

import React, { useCallback, useEffect, useRef, useState } from "react";

import { generateRostraPosts } from "../AI/gameplayLazy.js";
import { isFeatureEnabled, useActiveFeatures } from "../../runtime/gameFeatures.js";
import { rostraNeedsUpdate } from "../../runtime/socialFeed.js";

const INK = "#f4f4f5";
const INK_SOFT = "rgba(244,244,245,0.56)";
const INK_FAINT = "rgba(244,244,245,0.34)";

export const RefreshIcon = ({ size = 15 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 4v6h-6" />
    <path d="M3 20v-6h6" />
    <path d="M5.2 9a8 8 0 0 1 13.6-2.6L21 10" />
    <path d="M18.8 15a8 8 0 0 1-13.6 2.6L3 14" />
  </svg>
);

// The one filled button an empty screen has: Refresh, with the cost under it.
export const RefreshButton = ({ busy = false, disabled = false, onClick }) => (
  <>
    <button
      type="button"
      className="oh-tap-row"
      onClick={onClick}
      disabled={busy || disabled}
      style={{ alignItems: "center", background: INK, border: "none", borderRadius: "999px", color: "#0b0b0d", cursor: busy || disabled ? "default" : "pointer", display: "inline-flex", fontFamily: "inherit", fontSize: "0.78rem", fontWeight: 800, gap: "0.4rem", marginTop: "0.65rem", opacity: disabled ? 0.5 : 1, padding: "0.42rem 1.05rem" }}
    >
      <RefreshIcon />
      <span>{busy ? "Refreshing…" : "Refresh"}</span>
    </button>
    <div style={{ color: INK_FAINT, fontSize: "0.66rem", marginTop: "0.5rem" }}>One AI request</div>
  </>
);

// Writes Rostra's posts when the panel is opened and the world has moved on
// since the last of them (runtime/socialFeed.js rostraNeedsUpdate): ONE request,
// at most once for each game and round whether it works or not, so a failure
// never loops. Not while a time skip runs (it writes the feed back with the
// world) and not in a game without social media. `retry` asks again on the
// player's press. Answers { busy, error, retry }.
export const useRostraOnOpen = ({ isOpen, feed, round, gameKey = "", turnRunning = false }) => {
  const on = isFeatureEnabled(useActiveFeatures(), "socialMedia");
  const due = on && rostraNeedsUpdate(feed, round);
  const key = `${gameKey}:${round}`;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tried = useRef("");
  const alive = useRef(true);
  const running = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const write = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      const { kept } = await generateRostraPosts();
      if (!kept && alive.current) setError("No posts came back. Try again.");
    } catch (failure) {
      if (alive.current) setError(String(failure?.message || failure || "The posts could not be loaded."));
    } finally {
      running.current = false;
      if (alive.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !due || turnRunning || tried.current === key) return;
    tried.current = key;
    void write();
  }, [isOpen, due, turnRunning, key, write]);

  return { busy, error, retry: write, due };
};

// The main feed with nothing in it. `canPost`: not while a time skip runs (it
// writes the feed back with the world). `writing`: the write on opening is
// under way, so there is nothing to press.
const EmptyFeedRefresh = ({ canPost = true, writing = false }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { kept } = await generateRostraPosts();
      if (!kept) setError("No posts came back. Try again.");
    } catch (failure) {
      setError(String(failure?.message || failure || "The posts could not be loaded."));
    } finally {
      setBusy(false);
    }
  };
  if (writing) {
    return (
      <div style={{ padding: "1.6rem 1.1rem", textAlign: "center" }}>
        <div style={{ color: INK_SOFT, fontSize: "0.8rem" }}>Writing the day's posts…</div>
      </div>
    );
  }
  return (
    <div style={{ padding: "1.6rem 1.1rem", textAlign: "center" }}>
      <div style={{ color: INK, fontSize: "0.9rem", fontWeight: 750 }}>Nothing has been posted yet.</div>
      <div style={{ color: INK_SOFT, fontSize: "0.76rem", lineHeight: 1.45, marginTop: "0.35rem" }}>
        Refresh to see what the people who make the news are posting.
      </div>
      <RefreshButton busy={busy} disabled={!canPost} onClick={() => void refresh()} />
      {error && <div role="alert" data-no-translate style={{ color: "rgba(253,186,116,0.95)", fontSize: "0.72rem", lineHeight: 1.4, marginTop: "0.6rem", overflowWrap: "anywhere" }}>{error}</div>}
    </div>
  );
};

export default EmptyFeedRefresh;
