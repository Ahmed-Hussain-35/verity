import { useEffect, useState } from "react";

export default function App() {
  const [status, setStatus] = useState(null);

  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_URL}/api/health`)
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus({ backend: "down" }));
  }, []);

  return (
    <div style={{ padding: 24, fontFamily: "sans-serif" }}>
      <h1>Verity</h1>
      <pre>{JSON.stringify(status, null, 2)}</pre>
    </div>
  );
}