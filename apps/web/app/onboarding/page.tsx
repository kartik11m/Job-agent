"use client";

import { useEffect, useState } from "react";
import {
  api,
  CompletenessResponse,
  EducationItem,
  ExperienceItem,
  FullProfile,
  JobPreferences,
  SkillItem,
  SessionExpiredError,
} from "@/lib/api";
import { CompletenessBar } from "@/components/CompletenessBar";

const STEPS = [
  "1. Personal Info",
  "2. Education",
  "3. Experience",
  "4. Skills",
  "5. Job Preferences",
  "6. Review & Status",
];

export default function OnboardingPage() {
  const [currentStep, setCurrentStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingExperience, setSavingExperience] = useState(false);
  const [experienceError, setExperienceError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Profile States
  const [profile, setProfile] = useState<FullProfile>({});
  const [preferences, setPreferences] = useState<JobPreferences>({
    job_titles: [],
    industries: [],
    locations: [],
    work_modes: ["Remote", "Hybrid"],
    employment_types: ["Full-time"],
    currency: "USD",
    minimum_match_score: 75,
    max_applications_per_day: 5,
  });
  const [completeness, setCompleteness] = useState<CompletenessResponse | null>(null);

  // Form input states
  const [eduForm, setEduForm] = useState<EducationItem>({
    institution: "",
    degree: "B.Tech / B.E.",
    field_of_study: "Computer Science and Engineering",
    graduation_year: new Date().getFullYear(),
    grade_value: "",
  });

  const [expForm, setExpForm] = useState<ExperienceItem>({
    company_name: "",
    title: "",
    employment_type: "Full-time",
    start_date: new Date().toISOString().split("T")[0],
    is_current: true,
    description: "",
  });

  const [skillInput, setSkillInput] = useState({
    name: "",
    category: "Languages",
    proficiency: "Intermediate",
    years_experience: 1,
  });

  const [tagInput, setTagInput] = useState({
    jobTitle: "",
    location: "",
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const refreshCompleteness = async () => {
    try {
      const data = await api.getCompleteness();
      setCompleteness(data);
    } catch {
      // Backend may be starting
    }
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [profData, prefData, compData] = await Promise.allSettled([
        api.getProfile(),
        api.getPreferences(),
        api.getCompleteness(),
      ]);

      if (profData.status === "fulfilled") setProfile(profData.value);
      if (prefData.status === "fulfilled") setPreferences(prefData.value);
      if (compData.status === "fulfilled") setCompleteness(compData.value);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Step 1: Save Personal Info
  const handleSavePersonal = async () => {
    try {
      const updated = await api.updatePersonal(profile);
      setProfile(updated);
      await refreshCompleteness();
      showToast("Personal details saved!");
      setCurrentStep(1);
    } catch (err: any) {
      alert("Failed to save: " + err.message);
    }
  };

  // Step 2: Add Education
  const handleAddEducation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eduForm.institution || !eduForm.degree) return;
    try {
      const created = await api.addEducation(eduForm);
      setProfile((prev) => ({
        ...prev,
        educations: [...(prev.educations || []), created],
      }));
      setEduForm({
        institution: "",
        degree: "B.Tech / B.E.",
        field_of_study: "Computer Science",
        graduation_year: new Date().getFullYear(),
        grade_value: "",
      });
      await refreshCompleteness();
      showToast("Education added!");
    } catch (err: any) {
      alert("Error adding education: " + err.message);
    }
  };

  const handleDeleteEducation = async (id: string) => {
    try {
      await api.deleteEducation(id);
      setProfile((prev) => ({
        ...prev,
        educations: prev.educations?.filter((e) => e.id !== id),
      }));
      await refreshCompleteness();
    } catch (err: any) {
      alert("Delete failed: " + err.message);
    }
  };

  // Step 3: Add Experience
  const handleAddExperience = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingExperience || !expForm.company_name || !expForm.title) return;
    setSavingExperience(true);
    setExperienceError("");
    setNeedsSignIn(false);
    try {
      const created = await api.addExperience(expForm);
      setProfile((prev) => ({
        ...prev,
        experiences: [...(prev.experiences || []), created],
      }));
      setExpForm({
        company_name: "",
        title: "",
        employment_type: "Full-time",
        start_date: new Date().toISOString().split("T")[0],
        is_current: true,
        description: "",
      });
      await refreshCompleteness();
      showToast("Experience added!");
    } catch (error) {
      setNeedsSignIn(error instanceof SessionExpiredError);
      setExperienceError(error instanceof Error ? error.message : "Could not add the experience. Try again.");
    } finally {
      setSavingExperience(false);
    }
  };

  const handleDeleteExperience = async (id: string) => {
    try {
      await api.deleteExperience(id);
      setProfile((prev) => ({
        ...prev,
        experiences: prev.experiences?.filter((e) => e.id !== id),
      }));
      await refreshCompleteness();
    } catch (err: any) {
      alert("Delete failed: " + err.message);
    }
  };

  // Step 4: Add Skill
  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillInput.name.trim()) return;
    try {
      const created = await api.addSkill(skillInput);
      setProfile((prev) => ({
        ...prev,
        skills: [...(prev.skills || []), created],
      }));
      setSkillInput((prev) => ({ ...prev, name: "" }));
      await refreshCompleteness();
      showToast("Skill added!");
    } catch (err: any) {
      alert("Error adding skill: " + err.message);
    }
  };

  const handleDeleteSkill = async (id: string) => {
    try {
      await api.deleteSkill(id);
      setProfile((prev) => ({
        ...prev,
        skills: prev.skills?.filter((s) => s.id !== id),
      }));
      await refreshCompleteness();
    } catch (err: any) {
      alert("Delete failed: " + err.message);
    }
  };

  // Step 5: Save Preferences
  const handleSavePreferences = async () => {
    try {
      const updated = await api.updatePreferences(preferences);
      setPreferences(updated);
      await refreshCompleteness();
      showToast("Job preferences saved!");
      setCurrentStep(5);
    } catch (err: any) {
      alert("Error saving preferences: " + err.message);
    }
  };

  const addPreferenceTag = (field: "job_titles" | "locations", value: string) => {
    if (!value.trim()) return;
    if (!preferences[field].includes(value.trim())) {
      setPreferences((prev) => ({
        ...prev,
        [field]: [...prev[field], value.trim()],
      }));
    }
  };

  const removePreferenceTag = (field: "job_titles" | "locations", item: string) => {
    setPreferences((prev) => ({
      ...prev,
      [field]: prev[field].filter((t) => t !== item),
    }));
  };

  if (loading) {
    return (
      <div className="page-container" style={{ textAlign: "center", marginTop: 80 }}>
        <h2>Loading Profile Wizard...</h2>
      </div>
    );
  }

  return (
    <div className="page-container">
      {toastMessage && <div className="save-toast">✓ {toastMessage}</div>}

      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: "1.8rem", color: "var(--foreground)" }}>
          Candidate Profile Onboarding
        </h1>
        <p style={{ color: "var(--muted)", marginTop: 4 }}>
          Enter your professional information once. The AI will use these verified facts to match and apply for jobs.
        </p>
      </div>

      {/* Live Completeness Bar */}
      <CompletenessBar data={completeness} />

      {/* Step Tabs */}
      <div className="wizard-progress">
        {STEPS.map((step, idx) => (
          <div
            key={idx}
            className={`wizard-step-indicator ${
              currentStep === idx
                ? "active"
                : currentStep > idx
                ? "completed"
                : ""
            }`}
            onClick={() => setCurrentStep(idx)}
          >
            {step}
          </div>
        ))}
      </div>

      <div className="glass-card">
        {/* STEP 1: Personal Details */}
        {currentStep === 0 && (
          <div>
            <h2 style={{ marginBottom: 20 }}>Personal & Contact Details</h2>
            <div className="form-grid">
              <div className="form-group">
                <label>Full Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Kartik Sharma"
                  value={profile.full_name || ""}
                  onChange={(e) =>
                    setProfile({ ...profile, full_name: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label>Phone Number *</label>
                <input
                  type="tel"
                  placeholder="+1 (555) 000-0000"
                  value={profile.phone || ""}
                  onChange={(e) =>
                    setProfile({ ...profile, phone: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label>Current Location *</label>
                <input
                  type="text"
                  placeholder="e.g. San Francisco, CA / Bengaluru, India"
                  value={profile.current_location || ""}
                  onChange={(e) =>
                    setProfile({ ...profile, current_location: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label>Current Employment Status</label>
                <select
                  value={profile.employment_status || "Student"}
                  onChange={(e) =>
                    setProfile({ ...profile, employment_status: e.target.value })
                  }
                >
                  <option value="Student">Student / Fresher</option>
                  <option value="Employed">Currently Employed</option>
                  <option value="Actively Looking">Actively Looking</option>
                  <option value="Serving Notice">Serving Notice Period</option>
                </select>
              </div>

              <div className="form-group">
                <label>LinkedIn Profile URL</label>
                <input
                  type="url"
                  placeholder="https://linkedin.com/in/username"
                  value={profile.linkedin_url || ""}
                  onChange={(e) =>
                    setProfile({ ...profile, linkedin_url: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label>GitHub Profile URL</label>
                <input
                  type="url"
                  placeholder="https://github.com/username"
                  value={profile.github_url || ""}
                  onChange={(e) =>
                    setProfile({ ...profile, github_url: e.target.value })
                  }
                />
              </div>

              <div className="form-group full-width">
                <label>Portfolio / Personal Website</label>
                <input
                  type="url"
                  placeholder="https://yourportfolio.dev"
                  value={profile.portfolio_url || ""}
                  onChange={(e) =>
                    setProfile({ ...profile, portfolio_url: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="wizard-actions">
              <span />
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSavePersonal}
              >
                Save & Continue to Education →
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: Education */}
        {currentStep === 1 && (
          <div>
            <h2 style={{ marginBottom: 20 }}>Education Background</h2>

            {profile.educations && profile.educations.length > 0 && (
              <div className="items-list">
                {profile.educations.map((edu) => (
                  <div key={edu.id} className="item-card">
                    <div>
                      <strong style={{ fontSize: "1.05rem" }}>
                        {edu.degree} in {edu.field_of_study}
                      </strong>
                      <div style={{ color: "var(--muted)", marginTop: 4 }}>
                        {edu.institution} • Class of {edu.graduation_year}
                        {edu.grade_value ? ` • Grade: ${edu.grade_value}` : ""}
                      </div>
                    </div>
                    {edu.id && (
                      <button
                        className="btn btn-danger"
                        onClick={() => handleDeleteEducation(edu.id!)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={handleAddEducation}
              style={{
                background: "rgba(13, 19, 34, 0.4)",
                padding: 20,
                borderRadius: 8,
                border: "1px dashed var(--card-border)",
              }}
            >
              <h3 style={{ fontSize: "1rem", marginBottom: 16 }}>
                + Add Degree or Academic Credential
              </h3>
              <div className="form-grid">
                <div className="form-group">
                  <label>University / College *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Stanford University"
                    value={eduForm.institution}
                    onChange={(e) =>
                      setEduForm({ ...eduForm, institution: e.target.value })
                    }
                  />
                </div>
                <div className="form-group">
                  <label>Degree *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. B.Tech / B.S."
                    value={eduForm.degree}
                    onChange={(e) =>
                      setEduForm({ ...eduForm, degree: e.target.value })
                    }
                  />
                </div>
                <div className="form-group">
                  <label>Field of Study / Stream *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Computer Science and Engineering"
                    value={eduForm.field_of_study}
                    onChange={(e) =>
                      setEduForm({ ...eduForm, field_of_study: e.target.value })
                    }
                  />
                </div>
                <div className="form-group">
                  <label>Graduation Year *</label>
                  <input
                    type="number"
                    required
                    value={eduForm.graduation_year}
                    onChange={(e) =>
                      setEduForm({
                        ...eduForm,
                        graduation_year: parseInt(e.target.value) || 2026,
                      })
                    }
                  />
                </div>
                <div className="form-group">
                  <label>CGPA or Percentage</label>
                  <input
                    type="text"
                    placeholder="e.g. 8.8 / 10 or 3.8 GPA"
                    value={eduForm.grade_value || ""}
                    onChange={(e) =>
                      setEduForm({ ...eduForm, grade_value: e.target.value })
                    }
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-secondary">
                Add Education Record
              </button>
            </form>

            <div className="wizard-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCurrentStep(0)}
              >
                ← Back
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setCurrentStep(2)}
              >
                Continue to Experience →
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Experience */}
        {currentStep === 2 && (
          <div>
            <h2 style={{ marginBottom: 20 }}>Work & Internship Experience</h2>

            {profile.experiences && profile.experiences.length > 0 && (
              <div className="items-list">
                {profile.experiences.map((exp) => (
                  <div key={exp.id} className="item-card">
                    <div>
                      <strong style={{ fontSize: "1.05rem" }}>
                        {exp.title} at {exp.company_name}
                      </strong>
                      <div style={{ color: "var(--muted)", marginTop: 4 }}>
                        {exp.employment_type} • Started: {exp.start_date}
                        {exp.is_current ? " (Current)" : ` - ${exp.end_date}`}
                      </div>
                      {exp.description && (
                        <p style={{ marginTop: 8, fontSize: "0.9rem", color: "#cbd5e1" }}>
                          {exp.description}
                        </p>
                      )}
                    </div>
                    {exp.id && (
                      <button
                        className="btn btn-danger"
                        onClick={() => handleDeleteExperience(exp.id!)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={handleAddExperience}
              style={{
                background: "rgba(13, 19, 34, 0.4)",
                padding: 20,
                borderRadius: 8,
                border: "1px dashed var(--card-border)",
              }}
            >
              <h3 style={{ fontSize: "1rem", marginBottom: 16 }}>
                + Add Experience or Internship
              </h3>
              <div className="form-grid">
                <div className="form-group">
                  <label>Company / Organization *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Acme Corp"
                    value={expForm.company_name}
                    onChange={(e) =>
                      setExpForm({ ...expForm, company_name: e.target.value })
                    }
                  />
                </div>
                <div className="form-group">
                  <label>Job Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Full Stack Intern / Software Engineer"
                    value={expForm.title}
                    onChange={(e) =>
                      setExpForm({ ...expForm, title: e.target.value })
                    }
                  />
                </div>
                <div className="form-group">
                  <label>Employment Type</label>
                  <select
                    value={expForm.employment_type}
                    onChange={(e) =>
                      setExpForm({ ...expForm, employment_type: e.target.value })
                    }
                  >
                    <option value="Internship">Internship</option>
                    <option value="Full-time">Full-time</option>
                    <option value="Contract">Contract</option>
                    <option value="Freelance">Freelance</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Start Date *</label>
                  <input
                    type="date"
                    required
                    value={expForm.start_date}
                    onChange={(e) =>
                      setExpForm({ ...expForm, start_date: e.target.value })
                    }
                  />
                </div>
                <div className="form-group">
                  <label>End Date</label>
                  <input
                    type="date"
                    disabled={expForm.is_current}
                    value={expForm.end_date || ""}
                    onChange={(e) =>
                      setExpForm({ ...expForm, end_date: e.target.value })
                    }
                  />
                </div>
                <div className="form-group full-width" style={{ display: "flex", alignItems: "center", gap: 8, marginTop: -4 }}>
                  <input
                    type="checkbox"
                    id="is_current_exp"
                    checked={expForm.is_current}
                    onChange={(e) =>
                      setExpForm({
                        ...expForm,
                        is_current: e.target.checked,
                        end_date: e.target.checked ? undefined : (expForm.end_date || new Date().toISOString().split("T")[0]),
                      })
                    }
                  />
                  <label htmlFor="is_current_exp" style={{ margin: 0, cursor: "pointer", fontWeight: 500, color: "var(--foreground)" }}>
                    I currently work here (Present)
                  </label>
                </div>
                <div className="form-group full-width">
                  <label>Description & Key Achievements</label>
                  <textarea
                    placeholder="Briefly describe what you built, key responsibilities, or technologies used..."
                    value={expForm.description || ""}
                    onChange={(e) =>
                      setExpForm({ ...expForm, description: e.target.value })
                    }
                  />
                </div>
              </div>
              {experienceError && <p role="alert">
                {experienceError}{" "}
                {needsSignIn && <a href="/login" target="_blank" rel="noopener">Open sign-in</a>}
              </p>}
              <button type="submit" className="btn btn-secondary" disabled={savingExperience}>
                {savingExperience ? "Saving…" : "Add Experience Entry"}
              </button>
            </form>

            <div className="wizard-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCurrentStep(1)}
              >
                ← Back
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setCurrentStep(3)}
              >
                Continue to Skills →
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: Skills */}
        {currentStep === 3 && (
          <div>
            <h2 style={{ marginBottom: 20 }}>Technical & Soft Skills</h2>

            {profile.skills && profile.skills.length > 0 && (
              <div className="tag-cloud" style={{ marginBottom: 24 }}>
                {profile.skills.map((skill) => (
                  <div key={skill.id} className="tag-chip">
                    <span>
                      {skill.name} ({skill.proficiency || "Intermediate"})
                    </span>
                    {skill.id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSkill(skill.id!)}
                        title="Remove skill"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={handleAddSkill}
              style={{
                background: "rgba(13, 19, 34, 0.4)",
                padding: 20,
                borderRadius: 8,
                border: "1px dashed var(--card-border)",
              }}
            >
              <h3 style={{ fontSize: "1rem", marginBottom: 16 }}>+ Add Skill Tag</h3>
              <div className="form-grid">
                <div className="form-group">
                  <label>Skill Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. React.js, Python, PostgreSQL, Docker"
                    value={skillInput.name}
                    onChange={(e) =>
                      setSkillInput({ ...skillInput, name: e.target.value })
                    }
                  />
                </div>
                <div className="form-group">
                  <label>Category</label>
                  <select
                    value={skillInput.category}
                    onChange={(e) =>
                      setSkillInput({ ...skillInput, category: e.target.value })
                    }
                  >
                    <option value="Languages">Programming Languages</option>
                    <option value="Frameworks">Frameworks & Libraries</option>
                    <option value="Databases">Databases & Storage</option>
                    <option value="Tools">DevOps & Cloud Tools</option>
                    <option value="Core CS">Core CS & Algorithms</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Proficiency</label>
                  <select
                    value={skillInput.proficiency}
                    onChange={(e) =>
                      setSkillInput({
                        ...skillInput,
                        proficiency: e.target.value,
                      })
                    }
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                    <option value="Expert">Expert</option>
                  </select>
                </div>
              </div>
              <button type="submit" className="btn btn-secondary">
                Add Skill
              </button>
            </form>

            <div className="wizard-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCurrentStep(2)}
              >
                ← Back
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setCurrentStep(4)}
              >
                Continue to Job Preferences →
              </button>
            </div>
          </div>
        )}

        {/* STEP 5: Job Preferences */}
        {currentStep === 4 && (
          <div>
            <h2 style={{ marginBottom: 20 }}>Job Search Preferences</h2>

            <div className="form-grid">
              <div className="form-group full-width">
                <label>Target Job Titles (Type & Press Add)</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    type="text"
                    placeholder="e.g. Full Stack Developer, Junior Python Engineer"
                    value={tagInput.jobTitle}
                    onChange={(e) =>
                      setTagInput({ ...tagInput, jobTitle: e.target.value })
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addPreferenceTag("job_titles", tagInput.jobTitle);
                        setTagInput({ ...tagInput, jobTitle: "" });
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      addPreferenceTag("job_titles", tagInput.jobTitle);
                      setTagInput({ ...tagInput, jobTitle: "" });
                    }}
                  >
                    Add
                  </button>
                </div>
                <div className="tag-cloud">
                  {preferences.job_titles.map((title) => (
                    <div key={title} className="tag-chip">
                      <span>{title}</span>
                      <button
                        type="button"
                        onClick={() => removePreferenceTag("job_titles", title)}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="form-group full-width">
                <label>Target Locations (Type & Press Add)</label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    type="text"
                    placeholder="e.g. Remote, San Francisco, New York, Bengaluru"
                    value={tagInput.location}
                    onChange={(e) =>
                      setTagInput({ ...tagInput, location: e.target.value })
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addPreferenceTag("locations", tagInput.location);
                        setTagInput({ ...tagInput, location: "" });
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      addPreferenceTag("locations", tagInput.location);
                      setTagInput({ ...tagInput, location: "" });
                    }}
                  >
                    Add
                  </button>
                </div>
                <div className="tag-cloud">
                  {preferences.locations.map((loc) => (
                    <div key={loc} className="tag-chip">
                      <span>{loc}</span>
                      <button
                        type="button"
                        onClick={() => removePreferenceTag("locations", loc)}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="form-group">
                <label>Minimum AI Match Score (0 - 100%)</label>
                <input
                  type="number"
                  min="50"
                  max="100"
                  value={preferences.minimum_match_score}
                  onChange={(e) =>
                    setPreferences({
                      ...preferences,
                      minimum_match_score: parseInt(e.target.value) || 75,
                    })
                  }
                />
              </div>

              <div className="form-group">
                <label>Max Applications Per Day (Throttle limit)</label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={preferences.max_applications_per_day}
                  onChange={(e) =>
                    setPreferences({
                      ...preferences,
                      max_applications_per_day: parseInt(e.target.value) || 5,
                    })
                  }
                />
              </div>
            </div>

            <div className="wizard-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCurrentStep(3)}
              >
                ← Back
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSavePreferences}
              >
                Save Preferences & Review →
              </button>
            </div>
          </div>
        )}

        {/* STEP 6: Review & Completeness Summary */}
        {currentStep === 5 && (
          <div>
            <h2 style={{ marginBottom: 16 }}>Candidate Profile Review</h2>
            <p style={{ color: "var(--muted)", marginBottom: 24 }}>
              Here is your verified candidate profile summary. The matching engine will use this structured data to analyze job openings.
            </p>

            <div style={{ display: "grid", gap: 16, marginBottom: 28 }}>
              <div className="item-card">
                <div>
                  <strong>Candidate:</strong> {profile.full_name || "Not provided"} • {profile.current_location || "Location not set"}
                  <div style={{ color: "var(--muted)", marginTop: 4 }}>
                    Email: {profile.phone || "No phone"} • LinkedIn: {profile.linkedin_url || "None"}
                  </div>
                </div>
                <button className="btn btn-secondary" onClick={() => setCurrentStep(0)}>
                  Edit
                </button>
              </div>

              <div className="item-card">
                <div>
                  <strong>Education:</strong> {profile.educations?.length || 0} degree(s) added
                  <div style={{ color: "var(--muted)", marginTop: 4 }}>
                    {profile.educations?.map((e) => e.degree).join(", ") || "No education added yet"}
                  </div>
                </div>
                <button className="btn btn-secondary" onClick={() => setCurrentStep(1)}>
                  Edit
                </button>
              </div>

              <div className="item-card">
                <div>
                  <strong>Skills:</strong> {profile.skills?.length || 0} technical skill(s) listed
                  <div style={{ color: "var(--muted)", marginTop: 4 }}>
                    {profile.skills?.map((s) => s.name).join(", ") || "No skills added yet"}
                  </div>
                </div>
                <button className="btn btn-secondary" onClick={() => setCurrentStep(3)}>
                  Edit
                </button>
              </div>

              <div className="item-card">
                <div>
                  <strong>Target Roles:</strong> {preferences.job_titles.join(", ") || "Any"}
                  <div style={{ color: "var(--muted)", marginTop: 4 }}>
                    Min Match: {preferences.minimum_match_score}% • Max Apps/Day: {preferences.max_applications_per_day}
                  </div>
                </div>
                <button className="btn btn-secondary" onClick={() => setCurrentStep(4)}>
                  Edit
                </button>
              </div>
            </div>

            <div style={{ textAlign: "center", padding: "24px 0" }}>
              <h3 style={{ marginBottom: 8, color: "var(--primary)" }}>
                🎉 Onboarding Profile Configured!
              </h3>
              <p style={{ color: "var(--muted)", marginBottom: 20 }}>
                Next step: Upload your PDF or DOCX resume to extract additional skills and activate vector matching.
              </p>
              <a href="/" className="btn btn-primary">
                Go to Main Dashboard →
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
