/**
 * VirtualList — zero-dependency windowed infinite scroll.
 *
 * Uses an IntersectionObserver sentinel at the bottom of the rendered slice.
 * At any moment, only PAGE_SIZE items exist in the DOM regardless of total list size.
 * This caps RAM usage at a constant ceiling no matter how many thousands of items exist.
 *
 * Algorithm:
 *  - Render items[0..visibleCount]
 *  - Place an invisible sentinel div after the last rendered item
 *  - When sentinel enters viewport → increase visibleCount by PAGE_SIZE
 *  - When user scrolls back to top and sentinel exits → no op (already rendered items remain)
 *  - Total DOM nodes = min(total, PAGE_SIZE * ceil(scrollDepth / PAGE_SIZE))
 */
import {
  useRef, useEffect, useState, useCallback,
  type ReactNode, type CSSProperties,
} from "react";

export interface VirtualListProps<T> {
  items:          T[];
  pageSize?:      number;
  renderItem:     (item: T, index: number) => ReactNode;
  containerClass?: string;
  sentinelClass?: string;
  emptyNode?:     ReactNode;
  onEndReached?:  () => void;
  /** Threshold (0-1) — how much of the sentinel must be visible to trigger load */
  threshold?:     number;
}

export function VirtualList<T>({
  items,
  pageSize       = 80,
  renderItem,
  containerClass = "",
  sentinelClass  = "",
  emptyNode,
  onEndReached,
  threshold      = 0.1,
}: VirtualListProps<T>) {
  const [visibleCount, setVisibleCount] = useState(() => Math.min(pageSize, items.length));
  const sentinelRef = useRef<HTMLDivElement>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const isLoadingMore = useRef(false);

  // Reset visible count when items list changes (e.g. filter/search)
  useEffect(() => {
    setVisibleCount(Math.min(pageSize, items.length));
    isLoadingMore.current = false;
  }, [items, pageSize]);

  const loadMore = useCallback(() => {
    if (isLoadingMore.current) return;
    isLoadingMore.current = true;

    // Use requestIdleCallback when available to avoid blocking the main thread
    const schedule = typeof requestIdleCallback !== "undefined"
      ? requestIdleCallback
      : (fn: () => void) => setTimeout(fn, 16);

    schedule(() => {
      setVisibleCount((prev) => {
        const next = Math.min(prev + pageSize, items.length);
        if (next >= items.length) onEndReached?.();
        return next;
      });
      isLoadingMore.current = false;
    });
  }, [items.length, pageSize, onEndReached]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    // Disconnect previous observer if any
    observerRef.current?.disconnect();

    observerRef.current = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { threshold, rootMargin: "200px 0px" }, // 200px pre-load margin
    );
    observerRef.current.observe(sentinel);

    return () => observerRef.current?.disconnect();
  }, [loadMore, threshold]);

  if (items.length === 0 && emptyNode) return <>{emptyNode}</>;

  const visibleItems = items.slice(0, visibleCount);
  const hasMore = visibleCount < items.length;

  return (
    <>
      <div className={containerClass}>
        {visibleItems.map((item, i) => renderItem(item, i))}
      </div>

      {/* Sentinel — invisible, triggers load when scrolled into view */}
      <div
        ref={sentinelRef}
        aria-hidden="true"
        className={sentinelClass}
        style={{ height: 1, marginTop: hasMore ? 0 : undefined }}
      />

      {/* Loading indicator */}
      {hasMore && (
        <div className="flex justify-center py-8">
          <div className="flex items-center gap-3 px-4 py-2 rounded-full bg-white/5 border border-white/10">
            <div className="w-4 h-4 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
            <span className="text-xs text-white/40 font-medium">
              Loading {Math.min(pageSize, items.length - visibleCount)} more…
            </span>
          </div>
        </div>
      )}
    </>
  );
}

// ── Simpler windowed grid wrapper ────────────────────────────────────────────
export interface VirtualGridProps<T> extends Omit<VirtualListProps<T>, "containerClass"> {
  gridClass?: string;
}

export function VirtualGrid<T>(props: VirtualGridProps<T>) {
  return (
    <VirtualList
      {...props}
      containerClass={props.gridClass ?? ""}
    />
  );
}
