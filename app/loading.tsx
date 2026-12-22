import { ConstellationLoader } from './components/ConstellationLoader';

export default function Loading() {
  return (
    <div className="w-full h-dvh bg-black relative overflow-hidden">
      <ConstellationLoader visible label="Loading Battle Network" />
    </div>
  );
}
