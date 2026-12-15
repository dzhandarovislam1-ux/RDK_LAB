import Link from "next/link";
export default function NotFound() {
  return <main className="auth"><div className="card auth-card"><h1>Такой страницы нет</h1><p className="muted">Возможно, проект убрали в архив.</p><Link className="btn" href="/">На главную</Link></div></main>;
}
