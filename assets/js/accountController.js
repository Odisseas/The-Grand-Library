console.info("[Grand Library] accountController.js loaded");

const AVATAR_BUCKET = "grand-library-avatars";
const MAX_AVATAR_BYTES = 3 * 1024 * 1024;
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const AVAILABLE_THEMES = new Set(["archivist", "midnight", "forest", "rosewood", "coastal", "astral"]);
const AVAILABLE_TYPOGRAPHIES = new Set(["auto", "literary", "classical", "editorial", "modern"]);
const AVAILABLE_CURSORS = new Set(["auto", "quill", "magnifier", "compass"]);
const THEME_CURSORS = { archivist: "magnifier", midnight: "compass", forest: "quill", rosewood: "quill", coastal: "magnifier", astral: "compass" };

export function createAccountController({ $, getSupabaseClient, getInteraction, toast }) {
  let currentUser = null;
  let profile = null;
  let avatarUrl = null;
  let avatarRequestId = 0;
  let isOwner = false;
  let pendingEmail = "";

  function applyTheme(theme) {
    const selectedTheme = AVAILABLE_THEMES.has(theme) ? theme : "archivist";
    document.documentElement.dataset.theme = selectedTheme;
    getInteraction().setCursorStyle(AVAILABLE_CURSORS.has(profile?.preferences?.cursorStyle) && profile.preferences.cursorStyle !== "auto" ? profile.preferences.cursorStyle : THEME_CURSORS[selectedTheme]);
    const preview = $("themePreview");
    if (preview) preview.dataset.themePreview = selectedTheme;
  }

  function applyTypography(preference) {
    const selected = AVAILABLE_TYPOGRAPHIES.has(preference) ? preference : "auto";
    if (selected === "auto") delete document.documentElement.dataset.typography;
    else document.documentElement.dataset.typography = selected;
  }

  function setMessage(id, message, isError = false) {
    const element = $(id);
    element.textContent = message;
    element.classList.toggle("is-error", isError);
  }

  function setBusy(id, busy, busyText, idleText) {
    const button = $(id);
    button.disabled = busy;
    button.textContent = busy ? busyText : idleText;
  }

  function renderAvatar(url) {
    const image = $("accountAvatarImage");
    const fallback = $("accountAvatarFallback");
    const removeButton = $("removeAvatarBtn");
    const navImage = $("navAvatarImage");
    const navFallback = $("navAvatarFallback");

    avatarUrl = url || null;
    const displayName = profile?.display_name || "Reader";
    const initial = displayName.trim().charAt(0).toUpperCase() || "✦";

    if (url) {
      image.src = url;
      image.hidden = false;
      fallback.hidden = true;
      navImage.src = url;
      navImage.hidden = false;
      navFallback.hidden = true;
      removeButton.hidden = false;
    } else {
      image.removeAttribute("src");
      image.hidden = true;
      fallback.hidden = false;
      navImage.removeAttribute("src");
      navImage.hidden = true;
      navFallback.hidden = false;
      removeButton.hidden = true;
    }

    fallback.textContent = initial;
    navFallback.textContent = initial;
    $("navDisplayName").textContent = displayName;
  }

  function renderEmailState() {
    const panel = $("emailPendingPanel");
    panel.hidden = !pendingEmail;
    $("pendingEmailText").textContent = pendingEmail
      ? "A confirmation is pending for " + pendingEmail + ". Your current address remains active until Supabase completes the change."
      : "";
    $("showEmailFormBtn").textContent = pendingEmail ? "Change request" : "Change";
  }

  async function refreshAvatar(path) {
    const requestId = ++avatarRequestId;
    if (!path) {
      renderAvatar(null);
      return;
    }

    const { data, error } = await getSupabaseClient()
      .storage.from(AVATAR_BUCKET).createSignedUrl(path, 3600);

    if (requestId !== avatarRequestId) return;
    if (error || !data?.signedUrl) {
      console.warn("[Grand Library] Could not load private profile image.", error);
      renderAvatar(null);
      return;
    }

    renderAvatar(data.signedUrl);
  }

  async function load(user) {
    currentUser = user;
    $("accountCurrentEmail").textContent = user.email || "Not available";
    pendingEmail = user.new_email || "";
    renderEmailState();
    $("emailForm").hidden = true;
    setMessage("profileMessage", "Loading your profile…");

    const client = getSupabaseClient();
    const [profileResult, membershipResult] = await Promise.all([
      client.from("profiles")
        .select("user_id, display_name, avatar_path, preferences")
        .eq("user_id", user.id)
        .single(),
      client.from("library_members")
        .select("display_name")
        .eq("user_id", user.id)
        .single()
    ]);

    if (profileResult.error) {
      profile = null;
      setMessage("profileMessage", "Your profile could not be loaded: " + profileResult.error.message, true);
      return;
    }

    profile = profileResult.data;
    isOwner = membershipResult.data?.display_name === "You";
    $("accountExportCard").hidden = !isOwner;
    $("profileDisplayName").value = profile.display_name || "";
    const soundsEnabled = profile.preferences?.interfaceSounds !== false;
    const customCursorEnabled = profile.preferences?.customCursor !== false;
    const theme = AVAILABLE_THEMES.has(profile.preferences?.theme) ? profile.preferences.theme : "archivist";
    const typography = AVAILABLE_TYPOGRAPHIES.has(profile.preferences?.typography) ? profile.preferences.typography : "auto";
    const cursorStyle = AVAILABLE_CURSORS.has(profile.preferences?.cursorStyle) ? profile.preferences.cursorStyle : "auto";
    $("interfaceSoundsToggle").checked = soundsEnabled;
    $("customCursorToggle").checked = customCursorEnabled;
    $("themePreferenceSelect").value = theme;
    $("typographyPreferenceSelect").value = typography;
    $("cursorStyleSelect").value = cursorStyle;
    applyTheme(theme);
    applyTypography(typography);
    getInteraction().setSoundsEnabled(soundsEnabled);
    getInteraction().setCustomCursorEnabled(customCursorEnabled);
    setMessage("profileMessage", "");
    setMessage("preferencesMessage", "");
    renderAvatar(null);
    await refreshAvatar(profile.avatar_path);
  }

  async function saveProfile(event) {
    event.preventDefault();
    if (!currentUser || !profile) return;

    const displayName = $("profileDisplayName").value.trim();
    if (!displayName || displayName.length > 60) {
      setMessage("profileMessage", "Choose a display name between 1 and 60 characters.", true);
      return;
    }

    setBusy("saveProfileBtn", true, "Saving…", "Save profile");
    const { data, error } = await getSupabaseClient()
      .from("profiles")
      .update({ display_name: displayName })
      .eq("user_id", currentUser.id)
      .select("user_id, display_name, avatar_path, preferences")
      .single();

    setBusy("saveProfileBtn", false, "Saving…", "Save profile");
    if (error) {
      setMessage("profileMessage", error.message, true);
      return;
    }

    profile = data;
    $("profileDisplayName").value = data.display_name;
    renderAvatar(avatarUrl);
    setMessage("profileMessage", "Profile saved.");
  }

  function imageToWebp(file) {
    return new Promise((resolve, reject) => {
      const objectUrl = URL.createObjectURL(file);
      const image = new Image();

      image.onload = () => {
        const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");

        if (!context) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error("Your browser could not process this image."));
          return;
        }

        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => {
          URL.revokeObjectURL(objectUrl);
          if (!blob) {
            reject(new Error("The image could not be converted."));
            return;
          }
          if (blob.size > MAX_AVATAR_BYTES) {
            reject(new Error("The resized image is still larger than 3 MB."));
            return;
          }
          resolve(blob);
        }, "image/webp", 0.86);
      };

      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("That image could not be opened."));
      };

      image.src = objectUrl;
    });
  }

  async function uploadAvatar(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !currentUser || !profile) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setMessage("profileMessage", "Choose a JPG, PNG or WebP image.", true);
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      setMessage("profileMessage", "Choose an image smaller than 12 MB.", true);
      return;
    }

    setMessage("profileMessage", "Preparing your profile picture…");
    try {
      const blob = await imageToWebp(file);
      const path = currentUser.id + "/avatar.webp";
      const client = getSupabaseClient();
      const { error: uploadError } = await client.storage
        .from(AVATAR_BUCKET)
        .upload(path, blob, { contentType: "image/webp", cacheControl: "3600", upsert: true });

      if (uploadError) throw uploadError;

      const { data, error } = await client.from("profiles")
        .update({ avatar_path: path })
        .eq("user_id", currentUser.id)
        .select("user_id, display_name, avatar_path, preferences")
        .single();

      if (error) throw error;

      profile = data;
      await refreshAvatar(path);
      setMessage("profileMessage", "Profile picture updated.");
    } catch (error) {
      console.error("[Grand Library] Avatar upload failed.", error);
      setMessage("profileMessage", error.message || "The profile picture could not be uploaded.", true);
    }
  }

  async function removeAvatar() {
    if (!currentUser || !profile?.avatar_path) return;

    const path = profile.avatar_path;
    const { data, error } = await getSupabaseClient().from("profiles")
      .update({ avatar_path: null })
      .eq("user_id", currentUser.id)
      .select("user_id, display_name, avatar_path, preferences")
      .single();

    if (error) {
      setMessage("profileMessage", error.message, true);
      return;
    }

    profile = data;
    renderAvatar(null);
    const { error: removeError } = await getSupabaseClient().storage.from(AVATAR_BUCKET).remove([path]);
    setMessage("profileMessage", removeError ? "Photo removed from your profile, but its stored file could not be deleted." : "Profile picture removed.", Boolean(removeError));
  }

  async function updateEmail(event) {
    event.preventDefault();
    if (!currentUser) return;

    const email = $("newEmail").value.trim();
    if (!email || email.toLowerCase() === (currentUser.email || "").toLowerCase()) {
      setMessage("emailMessage", "Enter a different email address.", true);
      return;
    }

    setBusy("updateEmailBtn", true, "Sending…", "Send confirmation");
    const { data, error } = await getSupabaseClient().auth.updateUser({ email });
    setBusy("updateEmailBtn", false, "Sending…", "Send confirmation");

    if (error) {
      setMessage("emailMessage", error.message, true);
      return;
    }

    currentUser = data.user || currentUser;
    $("newEmail").value = "";
    $("emailForm").hidden = true;

    const confirmedImmediately = (data.user?.email || "").toLowerCase() === email.toLowerCase()
      && !data.user?.new_email;

    if (confirmedImmediately) {
      pendingEmail = "";
      $("accountCurrentEmail").textContent = data.user.email;
      setMessage("emailMessage", "Your email address has been updated.");
    } else {
      pendingEmail = data.user?.new_email || email;
      setMessage("emailMessage", "Confirmation request sent. Follow the instructions in the email(s) from Supabase.");
    }

    renderEmailState();
  }

  async function updatePassword(event) {
    event.preventDefault();
    const password = $("newPassword").value;
    const confirmation = $("confirmPassword").value;

    if (password.length < 8) {
      setMessage("passwordMessage", "Use a password with at least 8 characters.", true);
      return;
    }
    if (password !== confirmation) {
      setMessage("passwordMessage", "The passwords do not match.", true);
      return;
    }

    const button = $("updatePasswordBtn");
    button.disabled = true;
    button.textContent = "Updating…";
    const { error } = await getSupabaseClient().auth.updateUser({ password });
    button.disabled = false;
    button.textContent = "Change password";

    if (error) {
      setMessage("passwordMessage", error.message, true);
      return;
    }

    $("newPassword").value = "";
    $("confirmPassword").value = "";
    setMessage("passwordMessage", "Password updated successfully.");
  }

  async function updatePreference(key, value) {
    if (!currentUser || !profile) return;

    const previous = key === "theme"
      ? (AVAILABLE_THEMES.has(profile.preferences?.theme) ? profile.preferences.theme : "archivist")
      : key === "typography"
        ? (AVAILABLE_TYPOGRAPHIES.has(profile.preferences?.typography) ? profile.preferences.typography : "auto")
        : key === "cursorStyle"
          ? (AVAILABLE_CURSORS.has(profile.preferences?.cursorStyle) ? profile.preferences.cursorStyle : "auto")
          : profile.preferences?.[key] !== false;
    const nextValue = key === "theme"
      ? (AVAILABLE_THEMES.has(value) ? value : "archivist")
      : key === "typography"
        ? (AVAILABLE_TYPOGRAPHIES.has(value) ? value : "auto")
        : key === "cursorStyle"
          ? (AVAILABLE_CURSORS.has(value) ? value : "auto")
          : Boolean(value);
    const preferences = { ...(profile.preferences || {}), [key]: nextValue };

    if (key === "interfaceSounds") getInteraction().setSoundsEnabled(nextValue);
    if (key === "customCursor") getInteraction().setCustomCursorEnabled(nextValue);
    if (key === "theme") applyTheme(nextValue);
    if (key === "typography") applyTypography(nextValue);
    if (key === "cursorStyle") getInteraction().setCursorStyle(nextValue === "auto" ? THEME_CURSORS[profile.preferences?.theme || "archivist"] : nextValue);

    const { data, error } = await getSupabaseClient().from("profiles")
      .update({ preferences })
      .eq("user_id", currentUser.id)
      .select("user_id, display_name, avatar_path, preferences")
      .single();

    if (error) {
      if (key === "interfaceSounds") {
        getInteraction().setSoundsEnabled(previous);
        $("interfaceSoundsToggle").checked = previous;
      }
      if (key === "customCursor") {
        getInteraction().setCustomCursorEnabled(previous);
        $("customCursorToggle").checked = previous;
      }
      if (key === "theme") {
        applyTheme(previous);
        $("themePreferenceSelect").value = previous;
      }
      if (key === "typography") {
        applyTypography(previous);
        $("typographyPreferenceSelect").value = previous;
      }
      if (key === "cursorStyle") {
        $("cursorStyleSelect").value = previous;
        getInteraction().setCursorStyle(previous === "auto" ? THEME_CURSORS[profile.preferences?.theme || "archivist"] : previous);
      }
      setMessage("preferencesMessage", error.message, true);
      return;
    }

    profile = data;
    setMessage("preferencesMessage", "Preference saved.");
  }

  return {
    load,
    saveProfile,
    uploadAvatar,
    removeAvatar,
    updateEmail,
    showEmailForm: () => { $("emailForm").hidden = false; $("newEmail").focus(); },
    hideEmailForm: () => { $("emailForm").hidden = true; $("newEmail").value = ""; },
    updatePassword,
    updatePreference
  };
}
