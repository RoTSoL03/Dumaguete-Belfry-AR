import ReactDOM from 'react-dom/client';
import App from './app/App';
import './app/styles.css';

// Note: StrictMode is intentionally omitted. Its dev-mode double-mounting
// would start (and immediately restart) the camera + MindAR session twice.
ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
