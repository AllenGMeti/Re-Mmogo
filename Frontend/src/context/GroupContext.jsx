import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import groupService from "../services/groupService";
import { useAuth } from "./AuthContext";

const GroupContext = createContext(null);
const SELECTED_KEY = "re-mmogo-group";

function readSelected() {
  try {
    return Number(localStorage.getItem(SELECTED_KEY)) || null;
  } catch {
    return null;
  }
}

// Holds the groups the signed-in user belongs to and which one is "current".
export function GroupProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [groups, setGroups] = useState([]);
  const [selectedId, setSelectedId] = useState(readSelected);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const refreshGroups = useCallback(async () => {
    setLoading(true);
    try {
      setGroups((await groupService.getGroups()) || []);
      setError("");
    } catch (err) {
      setError(err.message || "Unable to load groups.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      refreshGroups();
    } else {
      setGroups([]);
    }
  }, [isAuthenticated, refreshGroups]);

  const selectGroup = useCallback((id) => {
    const value = Number(id) || null;
    setSelectedId(value);
    try {
      if (value) localStorage.setItem(SELECTED_KEY, String(value));
      else localStorage.removeItem(SELECTED_KEY);
    } catch {
      /* storage unavailable - selection just won't persist */
    }
  }, []);

  const currentGroup = useMemo(
    () => groups.find((g) => g.id === selectedId) || groups[0] || null,
    [groups, selectedId]
  );

  const value = useMemo(
    () => ({
      groups,
      currentGroup,
      isSignatory: Boolean(currentGroup?.is_signatory),
      loading,
      error,
      selectGroup,
      refreshGroups
    }),
    [groups, currentGroup, loading, error, selectGroup, refreshGroups]
  );

  return <GroupContext.Provider value={value}>{children}</GroupContext.Provider>;
}

export function useGroup() {
  const context = useContext(GroupContext);
  if (!context) throw new Error("useGroup must be used inside GroupProvider");
  return context;
}
