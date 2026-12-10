"use client";

import { useState } from "react";
import ProjectCard from "@/components/views/landing/projects/project-card";
import { resolveOptimizedImageUrl } from "@/utils/optimized-image-url";
import type { Project } from "@/types/student-projects";

type Course = { id: string; title?: { az?: string; en?: string } };

export default function FeedbacksFilter({
  projects, courses, locale, categoryMap,
}: {
  projects: Project[];
  courses: Course[];
  locale: string;
  categoryMap: Record<string, string>;
}) {
  const [selection, setSelection] = useState("");
  const isAz = locale === "az";
  const coursesById = new Map(courses.map((course) => [course.id, course]));
  const coursesByTitle = new Map(
    courses.flatMap((course) => [course.title?.az, course.title?.en]
      .filter((title): title is string => Boolean(title))
      .map((title) => [title.trim(), course] as const)),
  );
  const groups = new Map<string, string>();
  const reviews = projects.map((project) => {
    const category = project.category?.name?.trim();
    const course = (project.courseId ? coursesById.get(project.courseId) : undefined) ??
      (category ? coursesByTitle.get(category) : undefined);
    const key = course ? `course:${course.id}` : category ? `category:${category}` : "";
    const label = (isAz ? course?.title?.az : course?.title?.en) ||
      course?.title?.az || course?.title?.en ||
      (category && !isAz ? categoryMap[category] || category : category);
    if (key && label) groups.set(key, label);
    return { project, key };
  });
  const options = [...groups].sort((a, b) => a[1].localeCompare(b[1], isAz ? "az" : "en"));

  return (
    <>
      {options.length > 0 && (
        <label className="flex w-full max-w-sm flex-col gap-2 text-sm font-semibold">
          {isAz ? "Təlimə görə filtr" : "Filter by course"}
          <select className="rounded-xl border bg-white px-4 py-3 font-normal text-jsblack"
            value={selection} onChange={(event) => setSelection(event.target.value)}>
            <option value="">{isAz ? "Bütün təlimlər" : "All courses"}</option>
            {options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
      )}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 [@media(min-width:2500px)]:grid-cols-4">
        {reviews.filter(({ key }) => !selection || key === selection).map(({ project }, index) => (
          <ProjectCard key={project.id} title={project.title} description={project.description}
            link={project.link} category={project.category} categoryMap={categoryMap}
            imageUrl={resolveOptimizedImageUrl(project.imageUrl, "project")} loadEager={index === 0} />
        ))}
      </div>
    </>
  );
}
