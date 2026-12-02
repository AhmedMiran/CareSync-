"use client";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { ErrorState, Skeleton, Pagination } from "@/components/ui";
import type { Page } from "@/types/api";
export function EntityPicker<T>({
  label,
  queryKey,
  load,
  value,
  onChange,
  idOf,
  labelOf,
  minimum = 0,
  serverSearch = false,
  disabled = false,
}: {
  label: string;
  queryKey: readonly unknown[];
  load: (page: number, search: string) => Promise<Page<T>>;
  value: string;
  onChange: (id: string, item: T) => void;
  idOf: (item: T) => string;
  labelOf: (item: T) => string;
  minimum?: number;
  serverSearch?: boolean;
  disabled?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(timeout);
  }, [search]);
  const query = useQuery({
    queryKey: [...queryKey, page, serverSearch ? debounced : ""],
    queryFn: () => load(page, debounced),
    enabled: !disabled && (!serverSearch || debounced.length >= minimum),
    gcTime: minimum ? 0 : 300000,
  });
  const visible =
    query.data?.results.filter(
      (item) =>
        serverSearch ||
        labelOf(item).toLowerCase().includes(search.toLowerCase()),
    ) || [];
  return (
    <div className="form-stack">
      <label>
        {label}
        <input
          aria-label={`Search ${label.toLowerCase()}`}
          value={search}
          disabled={disabled}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder={
            minimum
              ? `Type at least ${minimum} characters`
              : "Filter this page…"
          }
        />
      </label>
      {disabled ? (
        <p className="muted">Select a clinic first.</p>
      ) : serverSearch && debounced.length < minimum ? (
        <small>Enter at least {minimum} characters to search.</small>
      ) : query.isPending ? (
        <Skeleton />
      ) : query.error ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          <select
            aria-label={`Choose ${label.toLowerCase()}`}
            value={visible.some((x) => idOf(x) === value) ? value : ""}
            onChange={(e) => {
              const selected = visible.find((x) => idOf(x) === e.target.value);
              if (selected) onChange(e.target.value, selected);
            }}
          >
            <option value="">Choose {label.toLowerCase()}</option>
            {visible.map((item) => (
              <option key={idOf(item)} value={idOf(item)}>
                {labelOf(item)}
              </option>
            ))}
          </select>
          {!visible.length && (
            <small>No matches. Try another search or page.</small>
          )}
          {query.data && (
            <Pagination {...query.data} page={page} onChange={setPage} />
          )}
        </>
      )}
    </div>
  );
}
