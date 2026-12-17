"use client";
import ProjectCard from "@/components/views/landing/projects/project-card";
import { useProjectModal } from "@/hooks/useProjectModal";
import { ProjectResponse } from "@/types/student-projects";
import { resolveOptimizedImageUrl } from "@/utils/optimized-image-url";
import "swiper/css";
import { useEffect, useId, useState } from "react";
import { MdChevronLeft, MdChevronRight } from "react-icons/md";
import type { Swiper as SwiperInstance } from "swiper";
import { A11y, Autoplay } from "swiper/modules";
import { Swiper, SwiperSlide } from "swiper/react";

interface SliderProps {
  data: ProjectResponse;
  controls?: "az" | "en";
}

export default function ProjectSlider({ data, controls }: SliderProps) {
  const [swiper, setSwiper] = useState<SwiperInstance | null>(null);
  const [canNavigate, setCanNavigate] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const isVideoOpen = useProjectModal((state) => state.isOpen);
  const sliderId = useId();

  useEffect(() => {
    if (!controls) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPreference = () => setReduceMotion(preference.matches);
    syncPreference();
    preference.addEventListener("change", syncPreference);
    return () => preference.removeEventListener("change", syncPreference);
  }, [controls]);

  // Do not keep moving while a review video is open or every card already fits.
  useEffect(() => {
    if (!controls || !swiper || swiper.destroyed) return;
    if (!canNavigate || isVideoOpen || reduceMotion) {
      swiper.autoplay.stop();
    } else if (!swiper.autoplay.running) {
      swiper.autoplay.start();
      if (swiper.autoplay.paused) swiper.autoplay.resume();
    }
  }, [controls, swiper, canNavigate, isVideoOpen, reduceMotion]);

  const syncNavigation = (instance: SwiperInstance) => {
    setCanNavigate(!instance.isLocked);
  };

  const navigate = (direction: "prev" | "next") => {
    if (!swiper || swiper.destroyed || swiper.isLocked) return;
    if (direction === "prev") swiper.slidePrev();
    else swiper.slideNext();
  };

  return (
    <div className="pt-1 pb-4 4xl:py-6">
      <Swiper
        id={sliderId}
        modules={controls ? [Autoplay, A11y] : [Autoplay]}
        autoplay={controls
          ? { delay: 3000, disableOnInteraction: false, pauseOnMouseEnter: true }
          : { delay: 2000, disableOnInteraction: false }}
        // Rewind works at every breakpoint without duplicating slides or requiring
        // more slides than the largest slidesPerView value.
        rewind={Boolean(controls)}
        loop={!controls && data.items.length > 3}
        watchOverflow
        onSwiper={(instance) => {
          if (controls) {
            setSwiper(instance);
            syncNavigation(instance);
          }
        }}
        onLock={controls ? syncNavigation : undefined}
        onUnlock={controls ? syncNavigation : undefined}
        spaceBetween={24}
        breakpoints={{
          0: { slidesPerView: 1 },
          640: { slidesPerView: 2 },
          992: { slidesPerView: 3 },
          2560: { slidesPerView: 4 },
          3540: { slidesPerView: 6 },
        }}
        className="!pb-4"
      >
        {data.items.map((project, idx) => (
          <SwiperSlide
            key={project.id}
            className="!h-[327px] rounded-3xl 4xl:rounded-[48px]"
          >
            <div className="h-full shadow-lg rounded-3xl 4xl:rounded-[48px]">
              <ProjectCard
                key={project.id}
                description={project.description}
                title={project.title}
                imageUrl={resolveOptimizedImageUrl(project.imageUrl, "project")}
                link={project.link}
                category={project.category}
                loadEager={idx === 0}
              />
            </div>
          </SwiperSlide>
        ))}
      </Swiper>
      {controls && data.items.length > 1 && (
        <div className="mt-4 flex items-center justify-center gap-4 4xl:mt-6">
          <button
            type="button"
            aria-label={controls === "az" ? "Əvvəlki rəy" : "Previous review"}
            aria-controls={sliderId}
            disabled={!canNavigate}
            onClick={() => navigate("prev")}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-jsyellow text-jsyellow transition-colors hover:bg-jsyellow hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jsyellow disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-jsyellow"
          >
            <MdChevronLeft size={28} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={controls === "az" ? "Növbəti rəy" : "Next review"}
            aria-controls={sliderId}
            disabled={!canNavigate}
            onClick={() => navigate("next")}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-jsyellow text-jsyellow transition-colors hover:bg-jsyellow hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jsyellow disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-jsyellow"
          >
            <MdChevronRight size={28} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
