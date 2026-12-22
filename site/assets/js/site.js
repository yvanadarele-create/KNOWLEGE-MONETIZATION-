// Links shared before the public pages existed point at /#/lesson/...: the
// learning area now lives at /learn/, so send them there.
if (location.hash.startsWith("#/")) location.replace(`/learn/${location.hash}`);
