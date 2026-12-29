"use client";
import Link from "next/link";
import { useState } from "react";
import { Avatar, Icon } from "./Icon";
import { Tapped } from "./Tapped";

export type ListedEmployee = { id: string; no: string; first: string; last: string; store: string | null; active: boolean; face: boolean };

const FILTERS = {
  active: { name: "Active", test: (e: ListedEmployee) => e.active },
  noFace: { name: "Needs face scan", test: (e: ListedEmployee) => e.active && !e.face },
  inactive: { name: "Inactive", test: (e: ListedEmployee) => !e.active },
};
type Filter = keyof typeof FILTERS;

/** Lets "penaflor" find "Peñaflor". */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function EmployeeList({ employees }: { employees: ListedEmployee[] }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("active");
  const words = plain(search).split(/\s+/).filter(Boolean);
  // Searching looks at everyone, so nobody seems to be missing because of a filter.
  const shown = employees.filter((e) => words.length
    ? words.every((w) => plain(`${e.first} ${e.last} ${e.no}`).includes(w))
    : FILTERS[filter].test(e));
  return (
    <>
      <label className="search">
        <Icon name="search" />
        <input type="search" placeholder="Search name or number" aria-label="Search name or number" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      {!words.length && (
        <div className="chips" role="group" aria-label="Show">
          {(Object.keys(FILTERS) as Filter[]).filter((key) => key !== "inactive" || employees.some(FILTERS.inactive.test)).map((key) => (
            <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {FILTERS[key].name} <span>{employees.filter(FILTERS[key].test).length}</span>
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="card muted">{words.length ? `Nobody matches “${search.trim()}”.` : filter === "noFace" ? "Everyone has a registered face." : "Nobody here."}</p>
      ) : (
        <ul className="list">
          {shown.map((e) => (
            <li key={e.id}>
              <Link href={`/employees/${e.id}`}>
                <Avatar first={e.first} last={e.last} />
                <span className="grow">
                  <strong>{e.last}, {e.first}</strong><Tapped /><br />
                  <span className="muted">{[e.no, e.store].filter(Boolean).join(" · ")}</span>
                </span>
                {!e.active ? <span className="tag">Inactive</span> : e.face ? <span className="tag good">Face registered</span> : <span className="tag warn">No face yet</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
