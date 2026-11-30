export default function Logo() {
  return (
    <div className="flex items-center gap-2">
      <div className="grid h-8 w-8 place-items-center rounded-lg bg-blue-600">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4">
          <path d="M4 7h10l5 5-5 5H4z" />
        </svg>
      </div>
      <span className="text-lg font-bold text-white">Viprojectcam</span>
    </div>
  );
}
