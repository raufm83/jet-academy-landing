import Image from "next/image";
import styles from "./preloader.module.css";

export default function Preloader() {
  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-[10000] flex flex-col items-center justify-center bg-white pointer-events-none ${styles.overlay}`}
    >
      <div className="flex w-full max-w-xl flex-col items-center px-8">
        <div className="relative mb-2 aspect-video w-full max-w-[300px] sm:max-w-[380px] md:max-w-[460px]">
          <Image
            src="/logos/jet-loading-compact.webp"
            alt=""
            fill
            priority
            unoptimized
            className="object-contain"
          />
        </div>
        <div className="mt-2 h-[2px] w-[220px] overflow-hidden bg-gray-100 sm:w-[260px] md:w-[290px]">
          <div className={`h-full origin-left bg-[#1560bd] ${styles.progress}`} />
        </div>
      </div>
    </div>
  );
}
