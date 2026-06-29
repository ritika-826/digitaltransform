/**
 * Applies step 5 runtime configuration to reshape the canonical candidate profile.
 */
import { normalizePhone, normalizeSkill } from './normalizers.js';

/**
 * Gets a nested value from an object using a dot-notation path.
 */
function getValByPath(obj, path) {
  if (!path) return obj;
  
  // Handle empty wildcard array projections like "skills[].name"
  if (path.includes('[]')) {
    const parts = path.split('[]');
    const arrayPath = parts[0];
    const itemPath = parts[1].startsWith('.') ? parts[1].slice(1) : parts[1];
    
    const arr = getValByPath(obj, arrayPath);
    if (!Array.isArray(arr)) return undefined;
    
    if (!itemPath) return arr;
    
    return arr.map(item => getValByPath(item, itemPath)).filter(val => val !== undefined);
  }

  // Convert array notation like key[0] to key.0
  const normalizedPath = path.replace(/\[(\d+)\]/g, '.$1');
  const parts = normalizedPath.split('.');
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined) return undefined;
    current = current[part];
  }
  return current;
}

/**
 * Sets a nested value on an object using a dot-notation path.
 */
function setValByPath(obj, path, val) {
  const parts = path.split('.');
  let current = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (current[part] === undefined || current[part] === null || typeof current[part] !== 'object') {
      current[part] = {};
    }
    current = current[part];
  }
  current[parts[parts.length - 1]] = val;
}

/**
 * Coerces a value to the specified type.
 */
function coerceType(val, type) {
  if (val === null || val === undefined) return null;
  
  if (type && type.endsWith('[]')) {
    const baseType = type.slice(0, -2);
    const arr = Array.isArray(val) ? val : [val];
    return arr.map(item => coerceType(item, baseType));
  }

  switch (type) {
    case 'string':
      return String(val);
    case 'number':
      const num = Number(val);
      return isNaN(num) ? null : num;
    case 'boolean':
      return Boolean(val);
    case 'array':
      return Array.isArray(val) ? val : [val];
    case 'object':
      return typeof val === 'object' ? val : null;
    default:
      return val;
  }
}

/**
 * Applies normalization transforms (lowercase, uppercase, trim) on a value.
 */
function applyConfigNormalization(val, transform) {
  if (val === null || val === undefined || !transform) return val;

  const transformString = (str) => {
    switch (transform.toUpperCase()) {
      case 'LOWERCASE':
        return typeof str === 'string' ? str.toLowerCase() : str;
      case 'UPPERCASE':
        return typeof str === 'string' ? str.toUpperCase() : str;
      case 'TRIM':
        return typeof str === 'string' ? str.trim() : str;
      case 'E164':
        const normalizedPhone = normalizePhone(String(str));
        return normalizedPhone.value || str;
      case 'CANONICAL':
        const normalizedSkill = normalizeSkill(String(str));
        return normalizedSkill.name || str;
      default:
        return str;
    }
  };

  if (Array.isArray(val)) {
    return val.map(item => {
      if (item && typeof item === 'object') {
        if (transform.toUpperCase() === 'CANONICAL' && item.name !== undefined) {
          return transformString(item.name);
        }
        const newItem = {};
        for (const k in item) {
          if (typeof item[k] === 'string') {
            newItem[k] = transformString(item[k]);
          } else {
            newItem[k] = item[k];
          }
        }
        return newItem;
      }
      return transformString(item);
    });
  }

  if (typeof val === 'object') {
    if (transform.toUpperCase() === 'CANONICAL' && val.name !== undefined) {
      return transformString(val.name);
    }
    return val;
  }

  return transformString(val);
}

/**
 * Reshapes a canonical profile based on a runtime configuration.
 * @param {object} canonicalProfile 
 * @param {object} config 
 * @returns {object} Reshaped profile or error object
 */
export function applyRuntimeConfig(canonicalProfile, config) {
  // If no config or config is set to default schema, return the canonical profile directly
  if (!config || config === 'use default schema' || (typeof config === 'object' && Object.keys(config).length === 0)) {
    return {
      success: true,
      profile: JSON.parse(JSON.stringify(canonicalProfile)) // deep copy
    };
  }

  let finalProfile = {};
  const missingRequiredFields = [];
  const onMissing = config.on_missing || "null"; // "null" | "omit" | "error"

  // 1. Process Fields array if provided
  if (Array.isArray(config.fields)) {
    config.fields.forEach(field => {
      const targetPath = field.path;
      const sourcePath = field.from || targetPath;
      
      let val = getValByPath(canonicalProfile, sourcePath);

      // Check if value is missing (undefined, null, or empty string/array)
      const isMissing = val === undefined || val === null || 
                        (typeof val === 'string' && val.trim() === '') ||
                        (Array.isArray(val) && val.length === 0);

      if (isMissing) {
        if (field.required) {
          missingRequiredFields.push({ path: targetPath, from: sourcePath });
          if (onMissing === "error") {
            return; // skip setting value, error will be thrown
          }
        }

        if (onMissing === "null") {
          setValByPath(finalProfile, targetPath, null);
        }
        // if "omit", we just do not add it to the final profile
        return;
      }

      // Apply type coercion
      if (field.type) {
        val = coerceType(val, field.type);
      }

      // Apply normalizations
      if (field.normalize) {
        val = applyConfigNormalization(val, field.normalize);
      }

      setValByPath(finalProfile, targetPath, val);
    });

    // Handle provenance mapping
    // If fields are reshaped, filter provenance to only include fields present in output
    if (Array.isArray(canonicalProfile.provenance)) {
      const finalProvenance = [];
      canonicalProfile.provenance.forEach(p => {
        // Match path prefix or exact match
        const matchingField = config.fields.find(f => {
          const target = f.path;
          const source = f.from || target;
          return p.field === source || p.field.startsWith(source + '.') || p.field.startsWith(source + ':');
        });

        if (matchingField) {
          // Remap field name in provenance to target path name
          const source = matchingField.from || matchingField.path;
          const remappedField = p.field.replace(source, matchingField.path);
          finalProvenance.push({
            field: remappedField,
            source: p.source,
            method: p.method
          });
        }
      });
      finalProfile.provenance = finalProvenance;
    }
  } else {
    // If no custom fields list, copy everything from canonical
    finalProfile = JSON.parse(JSON.stringify(canonicalProfile));
  }

  // If there are missing required fields and policy is "error", return error object immediately
  if (missingRequiredFields.length > 0 && onMissing === "error") {
    return {
      success: false,
      error: `Validation Error: Missing required field(s): ${missingRequiredFields.map(f => f.path).join(', ')}`,
      missing_fields: missingRequiredFields
    };
  }

  // 2. Apply include_confidence flag
  const includeConfidence = config.include_confidence !== false; // default true
  if (!includeConfidence) {
    // Remove confidence from root
    delete finalProfile.overall_confidence;

    // Remove confidence from skills array
    if (Array.isArray(finalProfile.skills)) {
      finalProfile.skills = finalProfile.skills.map(skill => {
        if (skill && typeof skill === 'object') {
          const { confidence, ...rest } = skill;
          return rest;
        }
        return skill;
      });
    }
  } else {
    // Ensure overall_confidence exists at root (or calculate/restore if we mapped fields)
    if (finalProfile.overall_confidence === undefined && canonicalProfile.overall_confidence !== undefined) {
      finalProfile.overall_confidence = canonicalProfile.overall_confidence;
    }
  }

  // Ensure candidate_id is copied over if not explicitly defined in fields config
  if (finalProfile.candidate_id === undefined && canonicalProfile.candidate_id !== undefined) {
    finalProfile.candidate_id = canonicalProfile.candidate_id;
  }

  // 3. Apply include_provenance flag
  const includeProvenance = config.include_provenance !== false; // default true
  if (!includeProvenance) {
    delete finalProfile.provenance;
  }

  return {
    success: true,
    profile: finalProfile
  };
}
