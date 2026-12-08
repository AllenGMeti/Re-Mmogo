import React from "react";
import { Link } from "react-router-dom";
import { useGroup } from "../../context/GroupContext";

// Wraps a page that only makes sense once the user belongs to a group.
export default function NeedsGroup({ title, children }) {
  const { currentGroup, loading } = useGroup();

  if (loading && !currentGroup) {
    return <p>Loading your groups...</p>;
  }

  if (!currentGroup) {
    return (
      <section>
        <h2>{title}</h2>
        <p>
          You are not part of a motshelo group yet. <Link to="/groups">Register a group</Link> or ask a
          signatory to enroll you.
        </p>
      </section>
    );
  }

  return children(currentGroup);
}
