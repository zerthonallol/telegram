import Icon from "./Icon";
import { AVATAR_GRADIENTS, initials } from "./utils";

export default function Avatar({
  name,
  color,
  size = 54,
  saved = false,
  online = false,
}: {
  name: string;
  color: number;
  size?: number;
  saved?: boolean;
  online?: boolean;
}) {
  const [a, b] = saved ? ["#72d5fd", "#2a9ef1"] : AVATAR_GRADIENTS[((color % 7) + 7) % 7];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <div
        className="flex h-full w-full select-none items-center justify-center rounded-full font-medium text-white"
        style={{ background: `linear-gradient(180deg, ${a}, ${b})`, fontSize: size * 0.4 }}
      >
        {saved ? <Icon n="bookmark" size={size * 0.5} /> : initials(name)}
      </div>
      {online && (
        <span
          className="absolute rounded-full bg-[#0ac630]"
          style={{
            width: size * 0.26,
            height: size * 0.26,
            right: 0,
            bottom: 0,
            border: "2px solid var(--bg)",
          }}
        />
      )}
    </div>
  );
}
