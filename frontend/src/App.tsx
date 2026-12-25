export default function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 680, margin: '40px auto', padding: '0 16px' }}>
      <h1>LMS Bahasa Jepang Acel Chanel — Frontend Scaffold</h1>
      <p>
        Proyek React + Vite + TypeScript siap dikembangkan oleh tim Frontend sesuai desain UI/UX.
      </p>
      <ul>
        <li>
          Kontrak API Markdown: <code>docs/API_CONTRACT.md</code>
        </li>
        <li>
          Swagger UI interaktif (saat backend berjalan):{' '}
          <a href="http://localhost:4000/api/docs" target="_blank" rel="noreferrer">
            http://localhost:4000/api/docs
          </a>
        </li>
      </ul>
    </main>
  );
}
