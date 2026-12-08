import React from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useGroup } from "../../context/GroupContext";

export default function AppLayout({ children }) {
  const { user, logout } = useAuth();
  const { groups, currentGroup, selectGroup } = useGroup();

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>

      <header className="app-header">
        <div>
          <h1>Re-Mmogo</h1>
          <p>Manage your motshelo groups in one place.</p>
        </div>
        <div>
          {groups.length > 1 && (
            <>
              <label htmlFor="group-switcher" className="visually-hidden">Current group</label>
              <select
                id="group-switcher"
                className="group-switcher"
                value={currentGroup?.id || ""}
                onChange={(event) => selectGroup(event.target.value)}
              >
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>{group.name}</option>
                ))}
              </select>
            </>
          )}
          {groups.length === 1 && <p>{currentGroup?.name}</p>}
          <p>{user?.full_name || user?.email || "Signed in"}</p>
          <button type="button" onClick={logout}>Logout</button>
        </div>
      </header>

      <nav aria-label="Primary navigation" className="app-nav">
        <NavLink to="/dashboard">Dashboard</NavLink>
        <NavLink to="/groups">Groups</NavLink>
        <NavLink to="/members">Members</NavLink>
        <NavLink to="/contributions">Contributions</NavLink>
        <NavLink to="/loans">Loans</NavLink>
        <NavLink to="/reports">Reports</NavLink>
        <NavLink to="/profile">Profile</NavLink>
      </nav>

      <main id="main-content" className="app-main">{children}</main>
    </div>
  );
}
