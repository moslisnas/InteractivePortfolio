import { ArcRotateCamera, Color3, HemisphericLight, Mesh, MeshBuilder, Scene, StandardMaterial, Vector3, SceneLoader, Matrix, InstancedMesh } from '@babylonjs/core';
import { InteractionService } from '../../core/interaction.service';
import '@babylonjs/loaders/glTF';

export class SceneBuilder {
  static setupScene(scene: Scene, canvas: HTMLCanvasElement, interactionService: InteractionService) {
    // Camera - Fixed offset from player
    // Initial position: (0, 12, -15) looking at player at origin
    // Vector from camera to target goes in positive Z direction
    // Camera is placed behind the origin along -Z, looking at the origin.
    // Using ArcRotate parameters ensures the camera stays oriented correctly.
    const camera = new ArcRotateCamera('camera', Math.PI, Math.PI / 4, 20, Vector3.Zero(), scene);
    camera.attachControl(canvas, true);
    camera.inputs.clear();
    camera.inertia = 0.7;
    camera.angularSensibilityX = 1000;
    camera.angularSensibilityY = 1000;
    camera.lowerRadiusLimit = 5;
    camera.upperRadiusLimit = 40;
    camera.wheelDeltaPercentage = 0.01;

    // Lights - Improved lighting for better visualization
    const ambientLight = new HemisphericLight('ambientLight', new Vector3(0.5, 1, 0.5), scene);
    ambientLight.intensity = 1.0; // Increased intensity
    ambientLight.groundColor = new Color3(0.3, 0.3, 0.4);

    const fillLight = new HemisphericLight('fillLight', new Vector3(-0.5, -1, -0.5), scene);
    fillLight.intensity = 0.8; // Increased intensity

    // Add a directional light for better illumination
    const directionalLight = new HemisphericLight('directionalLight', new Vector3(0, -1, 0), scene);
    directionalLight.intensity = 0.6;

    scene.collisionsEnabled = true;

    // No ground plane: scene should only show the player and optional guides.
    // If you want a background color, set scene.clearColor here.
    scene.clearColor = new Color3(0.2, 0.2, 0.3).toColor4(1); // lighter background for visibility
    // Guide objects (axes) - Optional for development/debugging
    const guideObjects: Mesh[] = [];
    const axisSize = 5;

    // X-axis (Red)
    const xLine = MeshBuilder.CreateTube('xAxis', { path: [Vector3.Zero(), new Vector3(axisSize, 0, 0)], radius: 0.1 }, scene);
    const xMat = new StandardMaterial('xMat', scene);
    xMat.emissiveColor = new Color3(1, 0, 0);
    xLine.material = xMat;
    guideObjects.push(xLine);

    // Y-axis (Green)
    const yLine = MeshBuilder.CreateTube('yAxis', { path: [Vector3.Zero(), new Vector3(0, axisSize, 0)], radius: 0.1 }, scene);
    const yMat = new StandardMaterial('yMat', scene);
    yMat.emissiveColor = new Color3(0, 1, 0);
    yLine.material = yMat;
    guideObjects.push(yLine);

    // Z-axis (Blue)
    const zLine = MeshBuilder.CreateTube('zAxis', { path: [Vector3.Zero(), new Vector3(0, 0, axisSize)], radius: 0.1 }, scene);
    const zMat = new StandardMaterial('zMat', scene);
    zMat.emissiveColor = new Color3(0, 0, 1);
    zLine.material = zMat;
    guideObjects.push(zLine);

    // Grid (white lines, visible only when guides are shown)
    const gridSize = 300;
    const gridStep = 1;
    const halfSize = gridSize / 2;

    const gridLines: Vector3[][] = [];

    // Vertical lines (along Z)
    for (let x = -halfSize; x <= halfSize; x += gridStep) {
      gridLines.push([new Vector3(x, 0, -halfSize), new Vector3(x, 0, halfSize)]);
    }

    // Horizontal lines (along X)
    for (let z = -halfSize; z <= halfSize; z += gridStep) {
      gridLines.push([new Vector3(-halfSize, 0, z), new Vector3(halfSize, 0, z)]);
    }

    const grid = MeshBuilder.CreateLineSystem('grid', { lines: gridLines }, scene);
    const gridMat = new StandardMaterial('gridMat', scene);
    gridMat.emissiveColor = new Color3(1, 1, 1);
    grid.material = gridMat;
    grid.isPickable = false;
    guideObjects.push(grid);

    interactionService.setScene(scene);
    interactionService.registerPointerObservable();

    return { camera, guideObjects };
  }

  /**
   * Generates terrain tiles (generic method for any rectangular area)
   * @param scene The Babylon.js scene
   * @param assetPath Full path to the asset GLB file
   * @param minCorner Top-left corner from camera view [x, z] (X negative, Z positive)
   * @param maxCorner Bottom-right corner from camera view [x, z] (X positive, Z negative)
   * @param tileSize Size of each tile (default 1.5)
   * @param scale Scale of the asset (default [2, 1, 2])
   * @returns Array of created terrain mesh containers
   */
  /**
   * Creates a single terrain tile from a GLB model at a given position.
   * This is the lowest-level primitive (1 tile = 1 GLB import), so you can
   * build arbitrary terrain layouts by calling it repeatedly.
   */
  static async createTerrainTile(
    scene: Scene,
    assetPath: string,
    position: Vector3,
    rotation: Vector3,
    scale: Vector3 = new Vector3(1, 1, 1)
  ): Promise<Mesh | null> {
    const encodedAssetPath = encodeURI(assetPath);

    console.log('Loading terrain tile from:', encodedAssetPath);
    console.log('Full URL would be:', window.location.origin + encodedAssetPath);
    console.log('Tile position:', position);

    try {
      const result = await SceneLoader.ImportMeshAsync(null, '', encodedAssetPath, scene);
      const meshes = result.meshes;

      if (meshes.length === 0) {
        return null;
      }

      // Create a container for this tile
      const container = MeshBuilder.CreateBox(
        `terrain-tile-${position.x}-${position.z}-${Date.now()}`,
        { size: 0.01 },
        scene
      );
      container.position = position;
      container.isVisible = false;
      container.checkCollisions = true;

      // Parent all loaded meshes to the container
      for (const mesh of meshes) {
        if (mesh instanceof Mesh && mesh !== container) {
          mesh.parent = container;
          mesh.scaling = scale;
          mesh.position = Vector3.Zero();
          mesh.rotation = rotation;
          mesh.checkCollisions = true; // Enable collisions for child meshes
        }
      }

      return container;
    } catch (error) {
      console.warn('Failed to load terrain tile', assetPath, 'at', position, error);
      return null;
    }
  }

  static async generateTerrainArea(
    scene: Scene,
    assetPath: string,
    minCorner: Vector3,
    maxCorner: Vector3,
    tileSize: number = 2,
    scale: Vector3 = new Vector3(1, 1, 1)
  ): Promise<Mesh[]> {
    const terrainTiles: Mesh[] = [];

    // Calculate actual min/max values for X and Z (handle any corner order)
    let minX = Math.min(minCorner.x, maxCorner.x);
    let maxX = Math.max(minCorner.x, maxCorner.x);
    let minZ = Math.min(minCorner.z, maxCorner.z);
    let maxZ = Math.max(minCorner.z, maxCorner.z);

    // Snap to global grid to prevent gaps and overlaps
    // Floor the minimum values to ensure we start within or at the boundary
    minX = Math.floor(minX / tileSize) * tileSize;
    minZ = Math.floor(minZ / tileSize) * tileSize;
    // Ceil the maximum values to ensure we reach or exceed the boundary
    maxX = Math.ceil(maxX / tileSize) * tileSize;
    maxZ = Math.ceil(maxZ / tileSize) * tileSize;

    let tileCount = 0;

    // Generate tiles for each grid position
    // Using <= to include the final boundary tile in each direction
    for (let x = minX; x <= maxX; x += tileSize) {
      for (let z = minZ; z <= maxZ; z += tileSize) {
        try {
          const tilePosition = new Vector3(x, 0, z);
          const tile = await this.createTerrainTile(scene, assetPath, tilePosition, Vector3.Zero(), scale);
          if (tile) {
            terrainTiles.push(tile);
            tileCount++;
          }
        } catch (error) {
          console.warn(`Failed to load terrain tile at position [${x}, ${z}]:`, error);
        }
      }
    }

    console.log(`Generated ${terrainTiles.length} terrain tiles from [${minCorner.x}, ${minCorner.z}] to [${maxCorner.x}, ${maxCorner.z}]`);
    return terrainTiles;
  }

  /**
   * Generates terrain path/line (generic method for linear paths)
   * @param scene The Babylon.js scene
   * @param assetPath Full path to the asset GLB file
   * @param startPoint Starting position [x, z]
   * @param endPoint Ending position [x, z]
   * @param tileSize Size of each tile (default 1.5)
   * @param scale Scale of the asset (default [2, 1, 2])
   * @returns Array of created terrain mesh containers
   */
  static async generateTerrainPath(
    scene: Scene,
    assetPath: string,
    startPoint: Vector3,
    endPoint: Vector3,
    tileSize: number = 1.5,
    scale: Vector3 = new Vector3(2, 1, 2)
  ): Promise<Mesh[]> {
    const pathTiles: Mesh[] = [];

    // Calculate the direction and distance
    const deltaX = endPoint.x - startPoint.x;
    const deltaZ = endPoint.z - startPoint.z;
    const distance = Math.sqrt(deltaX * deltaX + deltaZ * deltaZ);

    if (distance === 0) {
      console.warn('Start and end points are the same');
      return pathTiles;
    }

    // Normalize direction vector
    const dirX = deltaX / distance;
    const dirZ = deltaZ / distance;

    // Calculate number of tiles needed
    const numTiles = Math.round(distance / tileSize);

    // Generate path tiles along the line
    for (let i = 0; i <= numTiles; i++) {
      const tilePosition = new Vector3(
        startPoint.x + dirX * i * tileSize,
        0,
        startPoint.z + dirZ * i * tileSize
      );

      try {
        const encodedAssetPath = encodeURI(assetPath);

        console.log('Loading path asset from:', encodedAssetPath);
        console.log('Full URL would be:', window.location.origin + encodedAssetPath);
        console.log('Tile position:', tilePosition);

        const result = await SceneLoader.ImportMeshAsync(null, '', encodedAssetPath, scene);
        const meshes = result.meshes;

        if (meshes.length > 0) {
          // Create a container for this tile
          const container = MeshBuilder.CreateBox(`terrain-path-tile-${i}`, { size: 0.01 }, scene);
          container.position = tilePosition;
          container.isVisible = false;
          container.checkCollisions = true;

          // Parent all loaded meshes to the container
          for (const mesh of meshes) {
            if (mesh instanceof Mesh && mesh !== container) {
              mesh.parent = container;
              mesh.scaling = scale;
              mesh.position = Vector3.Zero();
            }
          }

          pathTiles.push(container);
        }
      } catch (error) {
        console.warn(`Failed to load path tile at position [${tilePosition.x}, ${tilePosition.z}]:`, error);
      }
    }

    console.log(`Generated ${pathTiles.length} terrain path tiles from [${startPoint.x}, ${startPoint.z}] to [${endPoint.x}, ${endPoint.z}]`);
    return pathTiles;
  }

  /**
   * Generates grass ground tiles to fill a specified area (convenience wrapper)
   * @param scene The Babylon.js scene
   * @param minCorner Vector3 with min X and Z coordinates (top-left)
   * @param maxCorner Vector3 with max X and Z coordinates (bottom-right)
   * @returns Array of created grass mesh containers
   */
  static async generateGrassArea(
    scene: Scene,
    minCorner: Vector3,
    maxCorner: Vector3
  ): Promise<Mesh[]> {
    const grassAssetPath = '/assets/kenney_nature-kit/Models/GLTF format/ground_grass.glb';
    return this.generateTerrainArea(scene, grassAssetPath, minCorner, maxCorner);
  }

  /**
   * Generates a path from start point to end point (convenience wrapper)
   * @param scene The Babylon.js scene
   * @param startPoint Starting position of the path [x, z]
   * @param endPoint Ending position of the path [x, z]
   * @returns Array of created path mesh containers
   */
  static async generatePath(
    scene: Scene,
    startPoint: Vector3,
    endPoint: Vector3
  ): Promise<Mesh[]> {
    const pathAssetPath = '/assets/kenney_nature-kit/Models/GLTF format/ground_pathTile.glb';
    return this.generateTerrainPath(scene, pathAssetPath, startPoint, endPoint);
  }

  /**
   * Creates a terrain area by loading the model once and cloning it to each position.
   * This is much faster than loading multiple times but renders properly.
   * @param scene The Babylon.js scene
   * @param assetPath Full path to the asset GLB file
   * @param minCorner Top-left corner [x, z]
   * @param maxCorner Bottom-right corner [x, z]
   * @param tileSize Size of each tile
   * @param scale Scale of the asset
   * @param rotation Rotation of each instance
   * @returns Array of created clone meshes
   */
  static async createTerrainAreaInstanced(
    scene: Scene,
    assetPath: string,
    minCorner: Vector3,
    maxCorner: Vector3,
    tileSize: number = 2,
    scale: Vector3 = new Vector3(1, 1, 1),
    rotation: Vector3 = Vector3.Zero()
  ): Promise<any[]> {
    const encodedAssetPath = encodeURI(assetPath);

    try {
      console.log(`Loading terrain model: ${assetPath}`);
      const result = await SceneLoader.ImportMeshAsync(null, '', encodedAssetPath, scene);
      if (result.meshes.length === 0) {
        console.warn(`No meshes loaded from ${assetPath}`);
        return [];
      }

      // Get the parent/first mesh
      const sourceMesh = result.meshes[0] as Mesh;
      sourceMesh.isVisible = false; // Hide the source
      sourceMesh.position = new Vector3(0, -10000, 0); // Move far away
      sourceMesh.checkCollisions = false;
      
      // Hide all descendant meshes
      sourceMesh.getChildren().forEach(child => {
        if (child instanceof Mesh) {
          child.isVisible = false;
          child.checkCollisions = false;
        }
      });

      // Calculate grid positions
      let minX = Math.min(minCorner.x, maxCorner.x);
      let maxX = Math.max(minCorner.x, maxCorner.x);
      let minZ = Math.min(minCorner.z, maxCorner.z);
      let maxZ = Math.max(minCorner.z, maxCorner.z);

      minX = Math.floor(minX / tileSize) * tileSize;
      minZ = Math.floor(minZ / tileSize) * tileSize;
      maxX = Math.ceil(maxX / tileSize) * tileSize;
      maxZ = Math.ceil(maxZ / tileSize) * tileSize;

      const clones: any[] = [];

      for (let x = minX; x <= maxX; x += tileSize) {
        for (let z = minZ; z <= maxZ; z += tileSize) {
          // Clone the source mesh
          const clone = sourceMesh.clone(`terrain-clone-${x}-${z}-${Math.random()}`, null);
          if (clone) {
            clone.position = new Vector3(x, 0, z);
            clone.scaling = scale;
            clone.rotation = rotation;
            clone.isVisible = true;
            clone.checkCollisions = true;
            
            // Ensure all child meshes are visible and have collisions
            clone.getChildren().forEach(child => {
              if (child instanceof Mesh) {
                child.isVisible = true;
                child.checkCollisions = true;
              }
            });
            
            clones.push(clone);
          }
        }
      }

      console.log(`Created ${clones.length} clones for ${assetPath} from [${minX}, ${minZ}] to [${maxX}, ${maxZ}]`);
      return clones;
    } catch (error) {
      console.warn('Failed to load terrain area with cloning', assetPath, error);
      return [];
    }
  }
}
