export default function LoginLoading() {
  return (
    <div className="flex items-center justify-center min-h-screen bg-black p-6">
      <div className="w-full max-w-xs border border-neutral-900 bg-[#0a0a0a] p-7 space-y-5 animate-pulse">
        <div className="h-4 w-16 bg-neutral-900 mx-auto" />
        <div className="space-y-3 pt-2">
          <div className="h-9 w-full bg-neutral-900" />
          <div className="h-9 w-full bg-neutral-900" />
          <div className="h-9 w-full bg-neutral-900" />
        </div>
      </div>
    </div>
  );
}
