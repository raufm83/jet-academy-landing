import SectionTitle from "@/components/shared/section-title";
import ProjectSlider from "@/components/views/landing/home/projects/slider";
import { Project } from "@/types/student-projects";
import api from "@/utils/api/axios";

async function fetchCourseReviews(courseId: string): Promise<Project[]> {
  try {
    const response = await api.get("/student-projects", {
      params: { limit: 100, order: "asc", courseId },
    });
    const items: Project[] = response.data?.items ?? [];
    return [...items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  } catch {
    return [];
  }
}

export default async function CourseReviews({
  courseId,
  locale,
}: {
  courseId?: string;
  locale: string;
}) {
  if (!courseId) return null;
  const reviews = await fetchCourseReviews(courseId);
  if (!reviews.length) return null;
  const isAz = locale === "az";

  return (
    <section id="course-reviews" className="flex flex-col gap-6 my-10">
      <SectionTitle
        title={isAz ? "Tələbə rəyləri" : "Student reviews"}
        description={
          isAz
            ? "Bu təlimi bitirən tələbələrimizin rəyləri"
            : "Reviews from students who completed this course"
        }
      />
      <ProjectSlider data={{ items: reviews }} controls={isAz ? "az" : "en"} />
    </section>
  );
}
