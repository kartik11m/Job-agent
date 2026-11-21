"""
Database Seeder Script for Job Agent.
Populates realistic sample candidate profiles, skills, job listings, and applications
for immediate testing and live dashboard demonstrations.

Usage:
    python -m app.seed
"""

import asyncio
from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker

from app.db import (
    ActionRequiredItem,
    Application,
    ApplicationAnswer,
    CandidateProfile,
    Education,
    Experience,
    JobListing,
    JobPreference,
    JobSource,
    RecruiterContact,
    Resume,
    Skill,
    User,
    database_url,
)
from app.dependencies import DEV_USER_EMAIL


async def seed():
    engine = create_async_engine(database_url())
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    print("🌱 [Seeder] Starting Job Agent database seed...")

    async with session_factory() as session:
        # 1. User
        res = await session.execute(select(User).where(User.email == DEV_USER_EMAIL))
        user = res.scalar_one_or_none()
        if not user:
            user = User(
                id=uuid4(),
                email=DEV_USER_EMAIL,
                name="Arjun Sharma",
                auth_provider="local",
            )
            session.add(user)
            await session.commit()
            await session.refresh(user)
            print(f"✓ Created user: {user.name} ({user.email})")
        else:
            print(f"ℹ User already exists: {user.name}")

        # 2. Candidate Profile
        prof_res = await session.execute(
            select(CandidateProfile).where(CandidateProfile.user_id == user.id)
        )
        profile = prof_res.scalar_one_or_none()
        if not profile:
            profile = CandidateProfile(
                user_id=user.id,
                full_name="Arjun Sharma",
                phone="+1 (415) 555-0192",
                current_location="San Francisco, CA",
                preferred_locations=["San Francisco, CA", "New York, NY", "Remote"],
                linkedin_url="https://linkedin.com/in/arjun-sharma-cs",
                github_url="https://github.com/arjun-sharma-dev",
                portfolio_url="https://arjunsharma.dev",
                employment_status="Actively looking",
                notice_period_days=0,
                joining_availability="Immediate",
                profile_completeness=92.0,
            )
            session.add(profile)
            await session.commit()
            await session.refresh(profile)
            print("✓ Created Candidate Profile")
        else:
            profile.profile_completeness = 92.0
            await session.commit()

        # 3. Educations
        edu_check = await session.execute(
            select(Education).where(Education.profile_id == profile.id)
        )
        if not edu_check.scalars().first():
            edu = Education(
                profile_id=profile.id,
                institution="University of California, Berkeley",
                degree="Bachelor of Science",
                field_of_study="Computer Science & Engineering",
                graduation_year=2024,
                grade_value="3.85 / 4.0",
                coursework=["Distributed Systems", "Algorithms & Data Structures", "Database Internals", "Artificial Intelligence"],
                is_verified=True,
            )
            session.add(edu)
            print("✓ Seeded Education history")

        # 4. Experiences
        exp_check = await session.execute(
            select(Experience).where(Experience.profile_id == profile.id)
        )
        if not exp_check.scalars().first():
            exp1 = Experience(
                profile_id=profile.id,
                company_name="CloudScale Technologies",
                title="Full-Stack Software Engineer Intern",
                employment_type="Internship",
                start_date=datetime(2023, 6, 1).date(),
                end_date=datetime(2023, 12, 1).date(),
                is_current=False,
                description="Built high-throughput microservices using FastAPI, Redis, and React. Optimized PostgreSQL database queries reducing API latency by 38%.",
                technologies=["Python", "FastAPI", "React", "PostgreSQL", "Docker", "Redis"],
            )
            exp2 = Experience(
                profile_id=profile.id,
                company_name="Berkeley AI Research Lab",
                title="Undergraduate Researcher",
                employment_type="Part-time",
                start_date=datetime(2024, 1, 15).date(),
                is_current=True,
                description="Researched semantic search techniques and vector retrieval algorithms using pgvector and embedding models.",
                technologies=["Python", "PyTorch", "pgvector", "SQLAlchemy"],
            )
            session.add_all([exp1, exp2])
            print("✓ Seeded Work Experience")

        # 5. Skills
        skill_check = await session.execute(
            select(Skill).where(Skill.profile_id == profile.id)
        )
        if not skill_check.scalars().first():
            skills_data = [
                ("Python", "Languages", "Expert", 3.0),
                ("TypeScript", "Languages", "Advanced", 2.5),
                ("JavaScript", "Languages", "Advanced", 3.0),
                ("SQL", "Languages", "Advanced", 3.0),
                ("FastAPI", "Frameworks", "Expert", 2.0),
                ("React", "Frameworks", "Advanced", 2.5),
                ("Next.js", "Frameworks", "Advanced", 2.0),
                ("PostgreSQL", "Databases", "Advanced", 2.5),
                ("Redis", "Databases", "Intermediate", 1.5),
                ("Docker", "Tools", "Advanced", 2.0),
                ("Git", "Tools", "Expert", 4.0),
            ]
            for name, cat, prof_level, yrs in skills_data:
                session.add(
                    Skill(
                        profile_id=profile.id,
                        name=name,
                        category=cat,
                        proficiency=prof_level,
                        years_experience=yrs,
                    )
                )
            print("✓ Seeded 11 Technical Skills")

        # 6. Preferences
        pref_check = await session.execute(
            select(JobPreference).where(JobPreference.user_id == user.id)
        )
        pref = pref_check.scalar_one_or_none()
        if not pref:
            pref = JobPreference(
                user_id=user.id,
                job_titles=["Software Engineer", "Full-Stack Engineer", "Backend Engineer", "AI Application Engineer"],
                industries=["Technology", "SaaS", "Fintech", "Artificial Intelligence"],
                locations=["San Francisco, CA", "Remote"],
                work_modes=["Remote", "Hybrid"],
                employment_types=["Full-time"],
                minimum_salary=95000,
                expected_salary=125000,
                currency="USD",
                minimum_match_score=70,
                max_applications_per_day=5,
            )
            session.add(pref)
            print("✓ Seeded Job Preferences")

        # 7. Resume
        resume_check = await session.execute(
            select(Resume).where(Resume.user_id == user.id)
        )
        if not resume_check.scalars().first():
            resume = Resume(
                user_id=user.id,
                storage_key="resumes/sample_arjun_sharma.pdf",
                original_filename="Arjun_Sharma_Software_Engineer_Resume.pdf",
                mime_type="application/pdf",
                file_size_bytes=104857,
                version_label="Primary Full-Stack",
                status="parsed",
                is_primary=True,
                extracted_text=(
                    "ARJUN SHARMA - Full-Stack & Systems Engineer\n"
                    "San Francisco, CA | arjun@berkeley.edu | linkedin.com/in/arjun-sharma-cs\n\n"
                    "EDUCATION: University of California, Berkeley - B.S. in Computer Science (GPA 3.85)\n\n"
                    "SKILLS: Python, TypeScript, React, Next.js, FastAPI, PostgreSQL, pgvector, Docker, Redis\n\n"
                    "EXPERIENCE: CloudScale Technologies (SWE Intern) - Built FastAPI microservices, reduced latency by 38%."
                ),
            )
            session.add(resume)
            print("✓ Seeded Primary Resume")

        # 8. Job Sources
        js_check = await session.execute(select(JobSource).limit(1))
        source = js_check.scalar_one_or_none()
        if not source:
            source = JobSource(
                name="greenhouse",
                adapter_type="greenhouse",
                is_active=True,
                poll_interval_seconds=3600,
            )
            session.add(source)
            await session.commit()
            await session.refresh(source)
            print("✓ Seeded Greenhouse Job Source")

        # 9. Realistic Job Listings
        jl_check = await session.execute(select(JobListing).limit(1))
        if not jl_check.scalars().first():
            listings_data = [
                {
                    "title": "Full-Stack Software Engineer",
                    "company_name": "Datadog",
                    "canonical_url": "https://boards.greenhouse.io/datadog/jobs/5001",
                    "description": (
                        "We are seeking a Full-Stack Software Engineer to build scalable web applications. "
                        "You will work with TypeScript, React, Python, and PostgreSQL to deliver high-performance user experiences."
                    ),
                    "location": "San Francisco, CA",
                    "work_mode": "Hybrid",
                    "salary_min": 120000,
                    "salary_max": 155000,
                    "required_skills": ["TypeScript", "React", "Python", "PostgreSQL", "Docker"],
                },
                {
                    "title": "Backend Systems Engineer",
                    "company_name": "Stripe",
                    "canonical_url": "https://boards.greenhouse.io/stripe/jobs/5002",
                    "description": (
                        "Join Stripe's core infrastructure team. Design and implement distributed API services "
                        "handling billions of dollars. Strong proficiency in Python or Go, Redis caching, and SQL required."
                    ),
                    "location": "Remote, US",
                    "work_mode": "Remote",
                    "salary_min": 140000,
                    "salary_max": 175000,
                    "required_skills": ["Python", "FastAPI", "Redis", "Distributed Systems", "SQL"],
                },
                {
                    "title": "AI Application Engineer",
                    "company_name": "Scale AI",
                    "canonical_url": "https://boards.greenhouse.io/scaleai/jobs/5003",
                    "description": (
                        "Develop next-generation AI agents and semantic retrieval pipelines. "
                        "Requirements: Experience with LLMs, pgvector or vector databases, Python, and Next.js."
                    ),
                    "location": "San Francisco, CA",
                    "work_mode": "Hybrid",
                    "salary_min": 135000,
                    "salary_max": 165000,
                    "required_skills": ["Python", "pgvector", "Next.js", "TypeScript", "FastAPI"],
                },
                {
                    "title": "Software Engineer, Frontend Platform",
                    "company_name": "Vercel",
                    "canonical_url": "https://boards.greenhouse.io/vercel/jobs/5004",
                    "description": (
                        "Build the web platform of the future. Looking for talented engineers deeply familiar with "
                        "React 19, Next.js App Router, TypeScript, and modern CSS architecture."
                    ),
                    "location": "Remote",
                    "work_mode": "Remote",
                    "salary_min": 130000,
                    "salary_max": 160000,
                    "required_skills": ["React", "Next.js", "TypeScript", "CSS", "Node.js"],
                },
            ]

            created_jobs = []
            for jd in listings_data:
                job = JobListing(
                    source_id=source.id,
                    external_id=str(uuid4())[:8],
                    canonical_url=jd["canonical_url"],
                    title=jd["title"],
                    company_name=jd["company_name"],
                    description=jd["description"],
                    location=jd["location"],
                    work_mode=jd["work_mode"],
                    employment_type="Full-time",
                    salary_min=jd["salary_min"],
                    salary_max=jd["salary_max"],
                    currency="USD",
                    required_skills=jd["required_skills"],
                    content_hash=str(uuid4().hex),
                    posted_at=datetime.now(tz=timezone.utc),
                )
                session.add(job)
                created_jobs.append(job)

            await session.commit()
            print("✓ Seeded 4 Sample Tech Job Listings")

            # 10. Sample Applications
            for i, job in enumerate(created_jobs[:2]):
                app = Application(
                    user_id=user.id,
                    job_listing_id=job.id,
                    status="prepared" if i == 0 else "submitted",
                    application_mode="automated",
                    match_score=88 if i == 0 else 94,
                    submitted_at=datetime.now(tz=timezone.utc) if i == 1 else None,
                    notes="Prepared automatically by Job Agent matching engine.",
                )
                session.add(app)
                await session.commit()
                await session.refresh(app)

                # Add a sample verified answer
                ans = ApplicationAnswer(
                    application_id=app.id,
                    question_text="Why are you interested in joining our engineering team?",
                    question_hash="abc123hash",
                    answer_text=(
                        f"I have verified background in {', '.join(job.required_skills[:3])} and built "
                        "distributed services with similar scalability requirements. I am excited to contribute "
                        f"to {job.company_name}'s high-impact engineering culture."
                    ),
                    answer_source="ai_draft",
                    requires_confirmation=True,
                    approved=True if i == 1 else False,
                )
                session.add(ans)

            print("✓ Seeded 2 Sample Applications with Answers")

        # 11. Recruiter Contacts
        rec_check = await session.execute(select(RecruiterContact).limit(1))
        if not rec_check.scalars().first():
            r1 = RecruiterContact(
                user_id=user.id,
                company_name="Datadog",
                name="Sarah Jenkins",
                role_title="Senior Technical Recruiter",
                email="sarah.jenkins@datadog.com",
                linkedin_url="https://linkedin.com/in/sarah-jenkins-talent",
                status="contacted",
                notes="Sent cold email regarding Full-Stack Engineer role.",
            )
            r2 = RecruiterContact(
                user_id=user.id,
                company_name="Stripe",
                name="Michael Chen",
                role_title="Engineering Recruiting Lead",
                email="mchen@stripe.com",
                linkedin_url="https://linkedin.com/in/michaelchen-recruiter",
                status="replied",
                notes="Replied! Scheduled initial screen for Tuesday at 2 PM.",
            )
            session.add_all([r1, r2])
            print("✓ Seeded Sample Recruiter Contacts")

        await session.commit()

    await engine.dispose()
    print("✨ [Seeder] Database seeding finished successfully! Ready to explore.")


if __name__ == "__main__":
    asyncio.run(seed())
