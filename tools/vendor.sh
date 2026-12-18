#!/bin/sh
# Copies the browser builds of three.js and cannon-es into www/vendor (no bundler needed).
set -e
cd "$(dirname "$0")/.."
T=node_modules/three
cp $T/build/three.module.js $T/build/three.core.js www/vendor/
cp $T/examples/jsm/loaders/GLTFLoader.js www/vendor/addons/loaders/
cp $T/examples/jsm/utils/SkeletonUtils.js $T/examples/jsm/utils/BufferGeometryUtils.js www/vendor/addons/utils/
cp node_modules/cannon-es/dist/cannon-es.js www/vendor/
cp node_modules/@supabase/supabase-js/dist/umd/supabase.js www/vendor/supabase.js
