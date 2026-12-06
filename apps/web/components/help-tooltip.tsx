"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AppIcon } from "./icons";

export interface HelpTooltipProps {
  text: string;
  title?: string;
  align?: "center" | "left" | "right";
  size?: number;
  light?: boolean;
}

interface Coords {
  top: number;
  left: number;
  placement: "top" | "bottom";
}

export function HelpTooltip({
  text,
  title,
  align = "center",
  size = 15,
  light = false
}: HelpTooltipProps) {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);

  function updatePosition() {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const maxWidth = 300;
    const vw = window.innerWidth;
    const placement: "top" | "bottom" = rect.top < 120 ? "bottom" : "top";

    let left: number;
    if (align === "left") {
      left = Math.min(Math.max(12, rect.left), vw - maxWidth - 12);
    } else if (align === "right") {
      left = Math.max(12, Math.min(rect.right - maxWidth, vw - maxWidth - 12));
    } else {
      left = Math.max(12, Math.min(rect.left + rect.width / 2 - maxWidth / 2, vw - maxWidth - 12));
    }

    const top = placement === "top" ? rect.top - 10 : rect.bottom + 10;
    setCoords({ top, left, placement });
  }

  function handleShow() {
    updatePosition();
    setOpen(true);
  }

  function handleHide() {
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => updatePosition();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open, align]);

  const portalBubble =
    open && coords && typeof document !== "undefined"
      ? createPortal(
          <span
            role="tooltip"
            className="help-tip-portal-bubble"
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              transform: coords.placement === "top" ? "translateY(-100%)" : "translateY(0)",
              zIndex: 99999
            }}
          >
            {title ? <strong className="help-tip-title">{title}</strong> : null}
            <span className="help-tip-text">{text}</span>
          </span>,
          document.body
        )
      : null;

  return (
    <span
      ref={triggerRef}
      className="help-tip-wrap"
      tabIndex={0}
      role="note"
      aria-label={title ? `${title}: ${text}` : text}
      onMouseEnter={handleShow}
      onMouseLeave={handleHide}
      onFocus={handleShow}
      onBlur={handleHide}
    >
      <span className={`help-tip-trigger${light ? " is-light" : ""}${open ? " is-active" : ""}`}>
        <AppIcon name="HelpCircle" size={size} />
      </span>
      {portalBubble}
    </span>
  );
}
